import type { SpeechPart, Silence } from './speech-part.ts'
import { endsSentence, type Word } from './words.ts'

/** The stretches of the clip that are not silent, in order. Pure. */
function speechParts(silences: readonly Silence[], clipSeconds: number): SpeechPart[] {
  const parts: SpeechPart[] = []
  let from = 0
  for (const silence of silences) {
    if (silence.start > from) parts.push({ start: from, end: silence.start })
    from = Math.max(from, silence.end)
  }
  if (from < clipSeconds) parts.push({ start: from, end: clipSeconds })
  return parts
}

const round = (seconds: number): number => Math.round(seconds * 1e6) / 1e6

/** Overlap in seconds between a word and a stretch of speech. */
const overlap = (word: Word, part: SpeechPart): number => Math.min(word.end, part.end) - Math.max(word.start, part.start)

/** Whisper stretches a sentence's last word up to the next speech, so a word that only touches speech this much (seconds) is not in it. */
const TOUCH = 0.1
/** How long a word that lost its time is given, per letter, at least. */
const SECONDS_PER_LETTER = 0.07
const SHORTEST_WORD = 0.12
/** A pause longer than this (seconds) is never inside one word: speech after it belongs to the next word. */
const LONGEST_PAUSE_IN_WORD = 0.3

/**
 * Fits one word into the speech. A word in speech is cut to the edges of the speech it overlaps. A word that only lies in silence
 * (or just touches speech) trails the speech before it, as whisper stretches words forward: it is moved to the end of that speech.
 * It leads the speech after it instead when the word before it ends a sentence (or none comes before); its length is estimated from its letters, as its own is bogus.
 */
function fitWord(word: Word, parts: readonly SpeechPart[], previous: Word | undefined): Word {
  const inside = parts.filter((part) => overlap(word, part) >= Math.min(TOUCH, (word.end - word.start) / 2))
  const first = inside[0]
  const last = inside.find((part, i) => i + 1 >= inside.length || (inside[i + 1]?.start ?? 0) - part.end > LONGEST_PAUSE_IN_WORD)
  if (first !== undefined && last !== undefined) return { ...word, start: Math.max(word.start, first.start), end: Math.min(word.end, last.end) }
  const before = parts.filter((part) => part.start <= word.start).pop()
  const after = parts.find((part) => part.start > word.start)
  const leads = before === undefined || (previous !== undefined && endsSentence(previous) && after !== undefined)
  const home = leads ? after ?? before : before
  if (home === undefined) return word
  const length = Math.min(Math.max(SHORTEST_WORD, word.text.length * SECONDS_PER_LETTER), home.end - home.start)
  return leads
    ? { ...word, start: home.start, end: round(home.start + length) }
    : { ...word, start: round(home.end - length), end: home.end }
}

/** Whisper starts the first word after a pause late (the word before took the time): it starts where its speech does when no word before it is in that speech. */
function leadIntoSpeech(word: Word, previous: Word | undefined, parts: readonly SpeechPart[]): Word {
  const part = parts.find((p) => p.start < word.start && word.start < p.end)
  if (part === undefined || previous === undefined || previous.end > part.start) return word
  return { ...word, start: part.start }
}

/** Words that landed on top of each other (squeezed into the same speech) share their joint stretch in order, by the length of their text. */
function separateOverlaps(words: readonly Word[]): Word[] {
  const result: Word[] = []
  for (let from = 0; from < words.length;) {
    let to = from + 1
    let end = words[from]?.end ?? 0
    while (to < words.length && (words[to]?.start ?? Infinity) < end - 1e-9) { end = Math.max(end, words[to]?.end ?? 0); to++ }
    const run = words.slice(from, to)
    const start = run[0]?.start ?? 0
    if (run.length === 1) result.push(...run)
    else {
      const total = run.reduce((sum, word) => sum + word.text.length, 0)
      let at = start
      for (const [i, word] of run.entries()) {
        const next = i === run.length - 1 ? end : at + (end - start) * word.text.length / total
        result.push({ ...word, start: round(at), end: round(next) })
        at = next
      }
    }
    from = to
  }
  return result
}

/** Makes word times hug the speech: Whisper's times are stretched over silence, so each word is clamped to the audio that is not silent. Pure. */
export function fitWordsToSpeech(words: readonly Word[], silences: readonly Silence[], clipSeconds: number): Word[] {
  const parts = speechParts(silences, clipSeconds)
  const fitted = words.map((word, i) => fitWord(word, parts, words[i - 1]))
  return separateOverlaps(fitted.map((word, i) => leadIntoSpeech(word, fitted[i - 1], parts)))
}
