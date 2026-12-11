import type { Word } from './words.ts'

/** The words for a thumbnail: the owner's `--title` as given, or else the transcript's main words. */
export function chooseTitle(_given: string | undefined, _words: readonly Word[]): string {
  return ''
}
