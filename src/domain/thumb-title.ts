import { UserError } from './user-error.ts'
import { edges, markFillers, type Word } from './words.ts'

/** The most words a thumbnail title may have (the brand kit: 3 to 4). */
export const MAX_TITLE_WORDS = 4

/** The longest line of a title, in characters (Caveat Bold at 116 px inside the painted box). */
export const MAX_LINE_CHARS = 14

/** How many words the fallback title takes from the transcript. */
const FALLBACK_WORDS = 3

/** Small everyday words that never make a title. */
const STOP_WORDS: ReadonlySet<string> = new Set((
  'a about above after again all also am an and any are as at be because been before being but by can could did do does doing don\'t down for from had has have he her here him his how i i\'m i\'ll i\'ve if in into is it it\'s its just like me more most my no not now of on one only or other our out over really she so some than that that\'s the their them then there these they this those to too up us very was we we\'re were what when where which who why will with would yeah you your you\'re'
).split(' '))

/** The title made from what was said: the most-said words (ties go to the one said first), in the order first spoken. */
function titleFromWords(words: readonly Word[]): string {
  const seen = new Map<string, { text: string; first: number; count: number }>()
  for (const [index, word] of markFillers(words).entries()) {
    const text = edges(word.text).core
    if (word.filler === true || text === '' || text.length > MAX_LINE_CHARS || STOP_WORDS.has(text.toLowerCase().replace(/’/g, "'"))) continue
    const entry = seen.get(text.toLowerCase())
    if (entry === undefined) seen.set(text.toLowerCase(), { text, first: index, count: 1 })
    else entry.count++
  }
  return [...seen.values()]
    .sort((a, b) => b.count - a.count || a.first - b.first)
    .slice(0, FALLBACK_WORDS)
    .sort((a, b) => a.first - b.first)
    .map((entry) => entry.text)
    .join(' ')
}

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
export function chooseTitle(given: string | undefined, words: readonly Word[]): string {
  const title = given === undefined ? titleFromWords(words) : given.trim().replace(/\s+/g, ' ')
  if (title === '') throw new UserError('I found no words in the video to make a title from. Give one with --title "..." (up to 4 words) and run it again.', 1)
  const count = title.split(' ').length
  if (count > MAX_TITLE_WORDS) throw new UserError(`The title has ${count} words; a thumbnail reads best with at most ${MAX_TITLE_WORDS} words. Shorten it and run it again.`, 1)
  if (splitTitle(title).some((line) => line.length > MAX_LINE_CHARS)) {
    throw new UserError(`The title does not fit: a line can hold at most ${MAX_LINE_CHARS} characters, and two lines at most. Use shorter words and run it again.`, 1)
  }
  return title
}
