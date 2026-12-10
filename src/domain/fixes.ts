import type { Word } from './words.ts'

/** One correction: the words Whisper heard (lower case, no punctuation) and what to write instead. */
export interface Fix { readonly wrong: readonly string[]; readonly right: readonly string[] }

/** Reads the text of a fixes file (lines `wrong => right`) at the boundary. Throws a UserError (exit 1) naming the bad line. */
export function parseFixes(_text: string, _fileName: string): Fix[] {
  return []
}

/** Applies the fixes to the words: case-insensitive, whole words, wrong may be several words. Pure. */
export function applyFixes(words: readonly Word[], _fixes: readonly Fix[]): Word[] {
  return [...words]
}
