import { readUserFile } from '../adapters/user-file.ts'
import { parseFixes, type Fix } from '../domain/fixes.ts'
import { parseVocabulary } from '../domain/vocabulary.ts'
import { UserError } from '../domain/user-error.ts'
import type { FlagValues } from './step.ts'

/** Flags more than one step reads, read in one place so `edit` never re-parses another step's words. */
export const FLAG_HELP = {
  out: '--out needs a folder, for example --out edits',
  words: '--words needs a file, for example --words words.txt',
  fix: '--fix needs a file, for example --fix fixes.txt',
} as const

/** The output folder from --out (default `out`); an empty one is refused. */
export function outDirFrom(flags: FlagValues): string {
  const outDir = flags.get('--out') ?? 'out'
  if (outDir === '') throw new UserError(FLAG_HELP.out, 1)
  return outDir
}

/** The owner's words (--words) and corrections (--fix), read and checked now so a bad file stops the run before anything is made. */
export function wordsAndFixesFrom(flags: FlagValues): { readonly extraWords?: readonly string[]; readonly fixes?: readonly Fix[] } {
  const wordsFile = flags.get('--words')
  const fixesFile = flags.get('--fix')
  return {
    ...(wordsFile === undefined ? {} : { extraWords: parseVocabulary(readUserFile(wordsFile, '--words', 'list of words'), wordsFile) }),
    ...(fixesFile === undefined ? {} : { fixes: parseFixes(readUserFile(fixesFile, '--fix', 'list of fixes'), fixesFile) }),
  }
}
