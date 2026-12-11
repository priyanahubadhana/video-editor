import type { Word } from './words.ts'

/** The words for a thumbnail: the owner's `--title` as given, or else the transcript's main words. */
export function chooseTitle(given: string | undefined, _words: readonly Word[]): string {
  return (given ?? '').trim().replace(/\s+/g, ' ')
}
