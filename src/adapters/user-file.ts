import { readFileSync, statSync } from 'node:fs'
import { UserError } from '../domain/user-error.ts'

const MAX_BYTES = 1_000_000

/** The one place that reads a small text file the owner wrote (a words file, a fixes file, a cut list); `label` says what kind, for the too-big sentence. Throws a UserError (exit 1) when it cannot. */
export function readUserFile(path: string, flag: string, label = 'list of words'): string {
  const tooBig = (): never => { throw new UserError(`${flag}: ${path} is too big for a ${label} (over 1 MB).`, 1) }
  try {
    const info = statSync(path)
    if (!info.isFile()) throw new UserError(`${flag}: I cannot read ${path}. Check the path.`, 1)
    if (info.size > MAX_BYTES) return tooBig()
    return readFileSync(path, 'utf8')
  } catch (error) {
    if (error instanceof UserError) throw error
    throw new UserError(`${flag}: I cannot read ${path}. Check the path.`, 1)
  }
}
