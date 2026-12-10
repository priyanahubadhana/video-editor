import type { Word } from './words.ts'

/** One caption on screen: its words and when it is shown (seconds). */
export interface CaptionLine { readonly text: string; readonly start: number; readonly end: number; readonly words: readonly Word[] }

const MAX_WORDS = 3
const MAX_CHARACTERS = 22
/** A silence this long between two words starts a new line (seconds; the small slack absorbs float rounding). */
const PAUSE = 0.3 - 1e-9

const toLine = (words: readonly Word[]): CaptionLine => ({
  text: words.map((word) => word.text).join(' '),
  start: words[0]?.start ?? 0,
  end: words[words.length - 1]?.end ?? 0,
  words,
})

const textLength = (words: readonly Word[]): number => words.map((word) => word.text).join(' ').length

const endsSentence = (words: readonly Word[]): boolean => /[.?!]["')\]]*$/.test(words[words.length - 1]?.text ?? '')

/** Groups spoken words into short caption lines. Pure. */
export function groupLines(words: readonly Word[]): CaptionLine[] {
  const groups: Word[][] = []
  for (const word of words) {
    const current = groups[groups.length - 1]
    if (current !== undefined && !endsSentence(current) && word.start - (current[current.length - 1]?.end ?? 0) < PAUSE && current.length < MAX_WORDS && textLength([...current, word]) <= MAX_CHARACTERS) current.push(word)
    else groups.push([word])
  }
  return groups.map(toLine)
}
