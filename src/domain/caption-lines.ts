import { edges, endsSentence as wordEndsSentence, type Word } from './words.ts'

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

const fits = (words: readonly Word[]): boolean => words.length <= MAX_WORDS && textLength(words) <= MAX_CHARACTERS

/** Cuts the words into units that must not be split: each stretch of words that spells one of the phrases (when it fits on a line), and every other word alone. */
function units(words: readonly Word[], phrases: readonly string[]): Word[][] {
  const wanted = phrases.map((phrase) => phrase.toLowerCase().split(/\s+/)).filter((tokens) => tokens.length > 1)
  const result: Word[][] = []
  for (let at = 0; at < words.length;) {
    const length = wanted.find((tokens) => tokens.every((token, k) => edges(words[at + k]?.text ?? '').core.toLowerCase() === token))?.length ?? 1
    const unit = words.slice(at, at + length)
    result.push(fits(unit) ? unit : words.slice(at, at + 1))
    at += result[result.length - 1]?.length ?? 1
  }
  return result
}

/** Groups spoken words into short caption lines; a vocabulary phrase stays on one line when it fits. Pure. */
export function groupLines(words: readonly Word[], phrases: readonly string[] = []): CaptionLine[] {
  const groups: Word[][] = []
  for (const unit of units(words, phrases)) {
    const current = groups[groups.length - 1]
    const first = unit[0]
    if (current !== undefined && first !== undefined && !endsSentence(current) && first.start - (current[current.length - 1]?.end ?? 0) < PAUSE && fits([...current, ...unit])) current.push(...unit)
    else groups.push([...unit])
  }
  const lines = groups.map(toLine)
  return lines.map((line, i) => {
    const heldTo = Math.min(Math.max(line.end, line.start + MIN_SHOWN), line.end + MAX_LINGER)
    const next = lines[i + 1]
    return { ...line, end: next === undefined ? heldTo : Math.min(heldTo, next.start) }
  })
}
