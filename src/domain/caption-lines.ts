import { endsSentence as wordEndsSentence, type Word } from './words.ts'

/** One caption on screen: its words and when it is shown (seconds). */
export interface CaptionLine { readonly text: string; readonly start: number; readonly end: number; readonly words: readonly Word[] }

const MAX_WORDS = 3
const MAX_CHARACTERS = 22
/** A line stays on screen at least this long (seconds), unless the next line starts sooner. */
const MIN_SHOWN = 0.5
/** ...but never past this long after its last word is spoken (seconds). */
const MAX_LINGER = 0.3
/** A silence this long between two words starts a new line (seconds; the small slack absorbs float rounding). */
const PAUSE = 0.3 - 1e-9

const toLine = (words: readonly Word[]): CaptionLine => ({
  text: words.map((word) => word.text).join(' '),
  start: words[0]?.start ?? 0,
  end: words[words.length - 1]?.end ?? 0,
  words,
})

const textLength = (words: readonly Word[]): number => words.map((word) => word.text).join(' ').length

const endsSentence = (words: readonly Word[]): boolean => {
  const last = words[words.length - 1]
  return last !== undefined && wordEndsSentence(last)
}

/** Groups spoken words into short caption lines. Pure. */
export function groupLines(words: readonly Word[], _phrases: readonly string[] = []): CaptionLine[] {
  const groups: Word[][] = []
  for (const word of words) {
    const current = groups[groups.length - 1]
    if (current !== undefined && !endsSentence(current) && word.start - (current[current.length - 1]?.end ?? 0) < PAUSE && current.length < MAX_WORDS && textLength([...current, word]) <= MAX_CHARACTERS) current.push(word)
    else groups.push([word])
  }
  const lines = groups.map(toLine)
  return lines.map((line, i) => {
    const heldTo = Math.min(Math.max(line.end, line.start + MIN_SHOWN), line.end + MAX_LINGER)
    const next = lines[i + 1]
    return { ...line, end: next === undefined ? heldTo : Math.min(heldTo, next.start) }
  })
}
