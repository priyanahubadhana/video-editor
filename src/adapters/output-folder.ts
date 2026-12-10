import { closeSync, existsSync, fstatSync, mkdirSync, statSync, openSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { UserError } from '../domain/user-error.ts'

/** The finished files of a claim. */
export interface OutputFiles { readonly videoPath: string; readonly jsonPath: string }

/** A name in the output folder that only this run owns: `<name>.mp4` (made at the end) and `<name>.json` for the step's data. */
export interface OutputClaim {
  /** Where to render: a temporary name next to the final one, so a half-made video never looks finished. */
  readonly videoPath: string
  /** Renames the finished video to its final name, then saves `data` as JSON next to it; the claim is then final. */
  commit(data: unknown): OutputFiles
  /** Gives the name back: removes the JSON and the partial video, but only files this run created. */
  abandon(): void
}

/** The one place that writes to the output folder. */
export interface OutputFolder {
  /** Throws a UserError (exit 1) when the folder is, or leads into, `inbox/`. Touches nothing. */
  assertWritable(): void
  /** Creates the folder if needed and claims a free `<base>.<step>`, `<base>.<step>-2`, ... name. */
  claim(base: string, step: string): OutputClaim
}

/** The real path `path` would have: symlinks resolved on the part that exists, the rest appended as written. */
function realPathEvenIfMissing(path: string): string {
  const full = resolve(path)
  const parent = dirname(full)
  if (existsSync(full)) return realpathSync(full)
  return parent === full ? full : join(realPathEvenIfMissing(parent), basename(full))
}

const isInInbox = (path: string): boolean => path.split(sep).some((segment) => segment.toLowerCase() === 'inbox')

/**
 * Claims `<base>.<step>`, or `<base>.<step>-2`, `-3`, ... by creating its .json with 'wx': only one process can win a name.
 * A name whose .mp4 or partial .mp4 already exists is skipped, so abandoning never removes a file that was not made by this run.
 */
function claimName(dir: string, base: string, step: string): OutputClaim {
  for (let n = 1; ; n++) {
    const name = n === 1 ? `${base}.${step}` : `${base}.${step}-${n}`
    const jsonPath = join(dir, `${name}.json`)
    const finalPath = join(dir, `${name}.mp4`)
    const videoPath = join(dir, `${name}.partial.mp4`)
    let json: number
    try { json = openSync(jsonPath, 'wx') } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'EEXIST') continue
      throw error
    }
    if (existsSync(finalPath) || existsSync(videoPath)) {
      closeSync(json)
      unlinkSync(jsonPath)
      continue
    }
    let settled = false
    return {
      videoPath,
      commit(data) {
        if (existsSync(finalPath)) throw new Error(`${finalPath} appeared while rendering; refusing to overwrite it`)
        renameSync(videoPath, finalPath)
        writeFileSync(json, JSON.stringify(data, null, 2))
        closeSync(json)
        settled = true
        return { videoPath: finalPath, jsonPath }
      },
      abandon() {
        if (settled) return
        settled = true
        // only remove the cut list if it is still the very file this run created
        const mine = fstatSync(json)
        closeSync(json)
        const now = statSync(jsonPath, { throwIfNoEntry: false })
        if (now !== undefined && now.ino === mine.ino && now.dev === mine.dev) unlinkSync(jsonPath)
        rmSync(videoPath, { force: true })
      },
    }
  }
}

export function realOutputFolder(dir: string): OutputFolder {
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
    claim(base, step) {
      mkdirSync(dir, { recursive: true })
      return claimName(dir, base, step)
    },
  }
}
