import type { SpeechPart, Silence } from './speech-part.ts'
import type { Word } from './words.ts'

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

/** How far a word is from a stretch of speech (0 when they overlap). */
const distance = (word: Word, part: SpeechPart): number => Math.max(0, word.start - part.end, part.start - word.end)

/** Fits one word into the speech: cut to the edges of the speech it overlaps, or, when it lies wholly in a silence, moved (keeping its length) to the nearest speech. */
function fitWord(word: Word, parts: readonly SpeechPart[]): Word {
  const overlapping = parts.filter((part) => part.start < word.end && part.end > word.start)
  const first = overlapping[0]
  const last = overlapping[overlapping.length - 1]
  if (first !== undefined && last !== undefined) return { ...word, start: Math.max(word.start, first.start), end: Math.min(word.end, last.end) }
  const nearest = parts.reduce<SpeechPart | undefined>((best, part) => (best === undefined || distance(word, part) < distance(word, best) ? part : best), undefined)
  if (nearest === undefined) return word
  const length = Math.min(word.end - word.start, nearest.end - nearest.start)
  return word.start >= nearest.end
    ? { ...word, start: round(nearest.end - length), end: nearest.end }
    : { ...word, start: nearest.start, end: round(nearest.start + length) }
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
  return separateOverlaps(words.map((word) => fitWord(word, parts)))
}
