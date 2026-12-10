import { closeSync, constants, copyFileSync, linkSync, existsSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, statSync, openSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { UserError } from '../domain/user-error.ts'
import { WORK_TEMP_PREFIX } from './stale-temp.ts'

/** The finished files of a claim: the data file, and the final path of each declared artifact that was actually made. */
export interface OutputFiles { readonly jsonPath: string; readonly artifacts: Readonly<Record<string, string>> }

/**
 * A name in the output folder that only this run owns: `<name>.json` for the step's data, plus one `<name>.<ext>` per artifact
 * the step declared (each made under a `<name>.partial.<ext>` name first, so a half-made file never looks finished).
 */
export interface OutputClaim {
  /** Where to write the declared artifact `ext`; throws for an extension the step did not declare. */
  partialPath(ext: string): string
  /** Writes text into the declared artifact `ext` (as its partial file; never overwrites). It becomes final when the claim is committed. */
  writeText(ext: string, text: string): void
  /** Fills the declared artifact `ext` (as its partial file) with `source`: a hard link when the disk allows, else a copy. Never overwrites; becomes final when the claim is committed. */
  linkOrCopy(ext: string, source: string): void
  /** Renames each partial artifact that exists to its final name (declared but never made: skipped, or with `requireAll`, refused before anything is renamed), then saves `data` as JSON; the claim is then final. */
  commit(data: unknown, options?: { readonly requireAll?: boolean }): OutputFiles
  /** Gives the name back: removes the JSON and any partial artifact, but only files this run created. */
  abandon(): void
}

/** The partial files of a claim, by the artifact extensions the step declared. */
export interface Partials<Ext extends string> {
  partialPath(ext: Ext): string
  writeText(ext: Ext, text: string): void
  linkOrCopy(ext: Ext, source: string): void
}

/** What `produce` should make: `<base>.<step>` (or the next free name), one artifact per extension, and the data file (`json` unless told). */
export interface ProduceRequest<Ext extends string> {
  readonly base: string
  readonly step: string
  readonly artifacts: readonly Ext[]
  readonly dataExtension?: string
}

/** A finished, committed output: the data saved, where it is, and the final path of every declared artifact. */
export interface Produced<Ext extends string, Data> {
  readonly data: Data
  readonly dataPath: string
  readonly files: Readonly<Record<Ext, string>>
}

/** A private temp folder for one job's work files; it is removed when the job ends, however it ends. */
export interface WorkFolder {
  /** Where a work file called `name` goes (nothing is created). */
  path(name: string): string
  /** Writes `text` as the work file `name` (never overwrites) and returns its path. */
  writeText(name: string, text: string): string
  /** Deletes the work file `name` when it is there, so a long job does not keep what it no longer needs. */
  remove(name: string): void
}

/** The one place that writes to the output folder. */
export interface OutputFolder {
  /**
   * Claims a free name, lets `make` fill the declared artifacts' partial files and return the data to save, then commits.
   * If `make` throws, or leaves a declared artifact unmade, the name is given back and the error passed on.
   */
  produce<Ext extends string, Data>(request: ProduceRequest<Ext>, make: (partials: Partials<Ext>) => Promise<Data>): Promise<Produced<Ext, Data>>
  /** Runs `use` with a fresh temp work folder and removes the folder afterwards, whether `use` finished or threw. */
  withWorkFolder<T>(use: (work: WorkFolder) => Promise<T>): Promise<T>
  /** Throws a UserError (exit 1) when the folder is, or leads into, `inbox/`. Touches nothing. */
  assertWritable(): void
  /** Creates the folder if needed and claims a free `<base>.<step>`, `<base>.<step>-2`, ... name; `extensions` are the artifacts besides the data file (for example `['mp4']`); the data file is `<name>.json`, or `<name>.<dataExtension>` (for example `words.json`). */
  claim(base: string, step: string, extensions?: readonly string[], dataExtension?: string): OutputClaim
}

/** The real path `path` would have: symlinks resolved on the part that exists, the rest appended as written. */
function realPathEvenIfMissing(path: string): string {
  const full = resolve(path)
  const parent = dirname(full)
  if (existsSync(full)) return realpathSync(full)
  return parent === full ? full : join(realPathEvenIfMissing(parent), basename(full))
}

const isInInbox = (path: string): boolean => path.split(sep).some((segment) => segment.toLowerCase() === 'inbox')

/** True when anything is at `path`, a symlink (even a dangling one) included: lstat does not follow it, existsSync does. */
const taken = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false }) !== undefined

/**
 * Claims `<base>.<step>`, or `<base>.<step>-2`, `-3`, ... by creating its .json with 'wx': only one process can win a name.
 * A name where any declared artifact (final or partial) already exists is skipped, so abandoning never removes a file that was not made by this run.
 */
function claimName(dir: string, base: string, step: string, extensions: readonly string[], dataExtension: string, link: Linker): OutputClaim {
  for (let n = 1; ; n++) {
    const name = n === 1 ? `${base}.${step}` : `${base}.${step}-${n}`
    const jsonPath = join(dir, `${name}.${dataExtension}`)
    const artifacts = extensions.map((ext) => ({ ext, partial: join(dir, `${name}.partial.${ext}`), final: join(dir, `${name}.${ext}`) }))
    let json: number
    try { json = openSync(jsonPath, 'wx') } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'EEXIST') continue
      throw error
    }
    if (artifacts.some(({ partial, final }) => taken(final) || taken(partial))) {
      closeSync(json)
      unlinkSync(jsonPath)
      continue
    }
    let settled = false
    return {
      partialPath(ext) {
        const artifact = artifacts.find((candidate) => candidate.ext === ext)
        if (artifact === undefined) throw new Error(`The step did not declare a .${ext} artifact (declared: ${extensions.join(', ') || 'none'})`)
        return artifact.partial
      },
      writeText(ext, text) {
        // 'wx': the partial name is this run's own; if anything is already there, stop rather than overwrite
        writeFileSync(this.partialPath(ext), text, { flag: 'wx' })
      },
      linkOrCopy(ext, source) {
        const partial = this.partialPath(ext)
        // a hard link costs no disk and no time; another disk or a file system without links falls back to a copy that refuses to overwrite
        try { link(source, partial) } catch (error) {
          if (error instanceof Error && 'code' in error && error.code === 'EEXIST') throw error
          copyFileSync(source, partial, constants.COPYFILE_EXCL)
        }
      },
      commit(data, options = {}) {
        const made = artifacts.filter(({ partial }) => taken(partial))
        const missing = artifacts.filter((artifact) => !made.includes(artifact))
        if (options.requireAll === true && missing.length > 0) throw new Error(`The step finished without making its .${missing.map(({ ext }) => ext).join(', .')}`)
        for (const { final } of made) {
          if (taken(final)) throw new Error(`${final} appeared while rendering; refusing to overwrite it`)
        }
        for (const { partial, final } of made) renameSync(partial, final)
        writeFileSync(json, JSON.stringify(data, null, 2))
        closeSync(json)
        settled = true
        return { jsonPath, artifacts: Object.fromEntries(made.map(({ ext, final }) => [ext, final])) }
      },
      abandon() {
        if (settled) return
        settled = true
        // only remove the data file if it is still the very file this run created
        const mine = fstatSync(json)
        closeSync(json)
        const now = statSync(jsonPath, { throwIfNoEntry: false })
        if (now !== undefined && now.ino === mine.ino && now.dev === mine.dev) unlinkSync(jsonPath)
        for (const { partial } of artifacts) rmSync(partial, { force: true })
      },
    }
  }
}

/**
 * The produce dance over any claim (the real folder's, or a test's fake): fill, then commit with every declared artifact made; on any failure give the name back.
 * Shared so that a fake output folder behaves exactly like the real one around its claim.
 */
export async function produceFrom<Ext extends string, Data>(claim: OutputClaim, artifacts: readonly Ext[], make: (partials: Partials<Ext>) => Promise<Data>): Promise<Produced<Ext, Data>> {
  try {
    const data = await make(claim)
    const committed = claim.commit(data, { requireAll: true })
    const files = {} as Record<Ext, string>
    for (const ext of artifacts) {
      const path = committed.artifacts[ext]
      // requireAll has already refused a commit with an artifact missing; this only satisfies the index type
      if (path === undefined) throw new Error(`The claim committed without its .${ext}`)
      files[ext] = path
    }
    return { data, dataPath: committed.jsonPath, files }
  } catch (error) {
    claim.abandon()
    throw error
  }
}

/** A work folder in the OS temp folder, named so that a run killed hard has it cleared by the next run (see stale-temp.ts). Shared with the test fake. */
export async function inTempWorkFolder<T>(use: (work: WorkFolder) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), WORK_TEMP_PREFIX))
  try {
    return await use({
      path: (name) => join(dir, name),
      writeText(name, text) {
        const path = join(dir, name)
        writeFileSync(path, text, { flag: 'wx' })
        return path
      },
      remove: (name) => rmSync(join(dir, name), { force: true }),
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Makes `path` a hard link to `existing`; fs.linkSync in the real program, a stand-in in tests. */
export type Linker = (existing: string, path: string) => void

export function realOutputFolder(dir: string, link: Linker = linkSync): OutputFolder {
  return {
    assertWritable() {
      if (existsSync(dir) && !statSync(dir).isDirectory()) {
        throw new UserError(`--out must be a folder, but ${dir} is a file. Use another --out folder.`, 1)
      }
      const real = realPathEvenIfMissing(dir)
      if (isInInbox(resolve(dir)) || isInInbox(real)) {
        throw new UserError(`Refusing to write into inbox/ (${real}): raw footage there is read-only. Use another --out folder.`, 1)
      }
    },
    claim(base, step, extensions = [], dataExtension = 'json') {
      mkdirSync(dir, { recursive: true })
      return claimName(dir, base, step, extensions, dataExtension, link)
    },
    produce(request, make) { return produceFrom(this.claim(request.base, request.step, request.artifacts, request.dataExtension), request.artifacts, make) },
    withWorkFolder: inTempWorkFolder,
  }
}
