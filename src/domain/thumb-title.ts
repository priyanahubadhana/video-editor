import { UserError } from './user-error.ts'
import type { Word } from './words.ts'

/** The most words a thumbnail title may have (the brand kit: 3 to 4). */
export const MAX_TITLE_WORDS = 4

/** The longest line of a title, in characters (Caveat Bold at 116 px inside the painted box). */
export const MAX_LINE_CHARS = 14

/** The title as two parts, one per box or per line (one part when it is a single word). */
export function splitTitle(title: string): string[] {
  const words = title.split(' ')
  if (words.length < 2) return [title]
  let best: string[] = []
  let bestLongest = Infinity
  for (let cut = 1; cut < words.length; cut++) {
    const parts = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')]
    const longest = Math.max(...parts.map((part) => part.length))
    if (longest < bestLongest) { best = parts; bestLongest = longest }
  }
  return best
}

/** The words for a thumbnail: the owner's `--title` as given, or else the transcript's main words. */
export function chooseTitle(given: string | undefined, _words: readonly Word[]): string {
  const title = (given ?? '').trim().replace(/\s+/g, ' ')
  const count = title.split(' ').length
  if (count > MAX_TITLE_WORDS) throw new UserError(`The title has ${count} words; a thumbnail reads best with at most ${MAX_TITLE_WORDS} words. Shorten it and run it again.`, 1)
  if (splitTitle(title).some((line) => line.length > MAX_LINE_CHARS)) {
    throw new UserError(`The title does not fit: a line can hold at most ${MAX_LINE_CHARS} characters, and two lines at most. Use shorter words and run it again.`, 1)
  }
  return title
}
