import { isRecord } from './is-record.ts'
import { UserError } from './user-error.ts'

/** One spoken word with its time in the video, seconds. */
export interface Word { readonly text: string; readonly start: number; readonly end: number; readonly filler?: true }

const unreadable = (why: string): never => {
  throw new UserError(`The transcriber gave an answer I cannot read (${why}). Check that the Whisper install works, then try again.`, 2)
}

/** Reads the transcriber's JSON output at the boundary: a list of words in time order, or a UserError (exit 2). */
export function parseWords(json: string): Word[] {
  let data: unknown
  try { data = JSON.parse(json) } catch { return unreadable('it is not JSON') }
  if (!Array.isArray(data)) return unreadable('it is not a list of words')
  const words: Word[] = []
  for (const [i, item] of data.entries()) {
    if (!isRecord(item) || typeof item.text !== 'string' || typeof item.start !== 'number' || typeof item.end !== 'number') {
      return unreadable(`word ${i + 1} has no text or no times`)
    }
    const { start, end } = item
    const text = item.text.replace(/\s+/g, ' ')
    if (/\p{Cc}/u.test(text)) return unreadable(`word ${i + 1} has a control character`)
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start) return unreadable(`word ${i + 1} has bad times`)
    const previous = words[words.length - 1]
    if (previous !== undefined && start < previous.start) return unreadable(`word ${i + 1} comes before the word before it`)
    words.push({ text, start, end })
  }
  return words
}

/** True when the word ends a sentence (. ? ! , possibly followed by a closing quote or bracket). */
export const endsSentence = (word: Word): boolean => /[.?!]["')\]]*$/.test(word.text)

/** A silence this long between two words is a break (seconds; the small slack absorbs float rounding). */
export const PAUSE = 0.3 - 1e-9

/** True when `next` must not share a caption line or a fix with `previous`: a sentence ends after it, or a pause lies between them. */
export const breaksBetween = (previous: Word, next: Word): boolean => endsSentence(previous) || next.start - previous.end >= PAUSE

const FILLER = /^(?:u+m+|u+h+|e+r+m+|h+m+)[.,?!]*$/i

/** Marks the filler sounds (um, uh, umm, erm, hmm) so captions can leave them out; the words stay in the list. */
export function markFillers(words: readonly Word[]): Word[] {
  return words.map((word) => FILLER.test(word.text) ? { ...word, filler: true } : word)
}

const EDGES = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su

/** A word split into the punctuation before it, the word itself and the punctuation after it. */
export function edges(text: string): { readonly before: string; readonly core: string; readonly after: string } {
  const [, before = '', core = text, after = ''] = EDGES.exec(text) ?? []
  return { before, core, after }
}
