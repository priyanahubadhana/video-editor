import { closeSync, constants, copyFileSync, linkSync, existsSync, fstatSync, lstatSync, mkdirSync, statSync, openSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { UserError } from '../domain/user-error.ts'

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
  /** Renames each partial artifact that exists to its final name (declared but never made: skipped), then saves `data` as JSON; the claim is then final. */
  commit(data: unknown): OutputFiles
  /** Gives the name back: removes the JSON and any partial artifact, but only files this run created. */
  abandon(): void
}

/** The one place that writes to the output folder. */
export interface OutputFolder {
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
      commit(data) {
        const made = artifacts.filter(({ partial }) => taken(partial))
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
  }
}
