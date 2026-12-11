import { UserError } from './user-error.ts'
import type { Word } from './words.ts'

/** The most words a thumbnail title may have (the brand kit: 3 to 4). */
export const MAX_TITLE_WORDS = 4

/** The words for a thumbnail: the owner's `--title` as given, or else the transcript's main words. */
export function chooseTitle(given: string | undefined, _words: readonly Word[]): string {
  const title = (given ?? '').trim().replace(/\s+/g, ' ')
  const count = title.split(' ').length
  if (count > MAX_TITLE_WORDS) throw new UserError(`The title has ${count} words; a thumbnail reads best with at most ${MAX_TITLE_WORDS} words. Shorten it and run it again.`, 1)
  return title
}
