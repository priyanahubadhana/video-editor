import { breaksBetween, edges, type Word } from './words.ts'

/** One caption on screen: its words and when it is shown (seconds). */
export interface CaptionLine { readonly text: string; readonly start: number; readonly end: number; readonly words: readonly Word[] }

/** How much one caption line may hold; the layout decides (a calm Shorts line is shorter than a landscape one). */
export interface LineLimits { readonly maxWords: number; readonly maxCharacters: number }

/** Landscape: 3 words or 22 characters. */
export const LANDSCAPE_LIMITS: LineLimits = { maxWords: 3, maxCharacters: 22 }
/** Shorts: 2 words or 14 characters, so nearly every caption is one pill. */
export const SHORTS_LIMITS: LineLimits = { maxWords: 2, maxCharacters: 14 }
/** A line stays on screen at least this long (seconds), unless the next line starts sooner. */
const MIN_SHOWN = 0.5
/** ...but never past this long after its last word is spoken (seconds). */
const MAX_LINGER = 0.3

const toLine = (words: readonly Word[]): CaptionLine => ({
  text: words.map((word) => word.text).join(' '),
  start: words[0]?.start ?? 0,
  end: words[words.length - 1]?.end ?? 0,
  words,
})

const textLength = (words: readonly Word[]): number => words.map((word) => word.text).join(' ').length

const unbroken = (words: readonly Word[]): boolean => words.every((word, k) => { const next = words[k + 1]; return next === undefined || !breaksBetween(word, next) })

const fits = (words: readonly Word[], limits: LineLimits): boolean => words.length <= limits.maxWords && textLength(words) <= limits.maxCharacters

/** Cuts the words into units that must not be split: each stretch of words that spells one of the phrases (when it fits on a line), and every other word alone. */
function units(words: readonly Word[], phrases: readonly string[], limits: LineLimits): Word[][] {
  const wanted = phrases.map((phrase) => phrase.toLowerCase().split(/\s+/)).filter((tokens) => tokens.length > 1)
  const result: Word[][] = []
  for (let at = 0; at < words.length;) {
    const length = wanted.find((tokens) => tokens.every((token, k) => edges(words[at + k]?.text ?? '').core.toLowerCase() === token))?.length ?? 1
    const unit = words.slice(at, at + length)
    result.push(fits(unit, limits) && unbroken(unit) ? unit : words.slice(at, at + 1))
    at += result[result.length - 1]?.length ?? 1
  }
  return result
}

/** Groups spoken words into short caption lines; a vocabulary phrase stays on one line when it fits. Pure. */
export function groupLines(words: readonly Word[], phrases: readonly string[] = [], limits: LineLimits = LANDSCAPE_LIMITS): CaptionLine[] {
  const groups: Word[][] = []
  for (const unit of units(words, phrases, limits)) {
    const current = groups[groups.length - 1]
    const first = unit[0]
    const previous = current?.at(-1)
    if (current !== undefined && previous !== undefined && first !== undefined && !breaksBetween(previous, first) && fits([...current, ...unit], limits)) current.push(...unit)
    else groups.push([...unit])
  }
  const lines = groups.map(toLine)
  return lines.map((line, i) => {
    const heldTo = Math.min(Math.max(line.end, line.start + MIN_SHOWN), line.end + MAX_LINGER)
    const next = lines[i + 1]
    return { ...line, end: next === undefined ? heldTo : Math.min(heldTo, next.start) }
  })
}
