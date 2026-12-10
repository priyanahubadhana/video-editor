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

/** Makes word times hug the speech: Whisper's times are stretched over silence, so each word is clamped to the audio that is not silent. Pure. */
export function fitWordsToSpeech(words: readonly Word[], silences: readonly Silence[], clipSeconds: number): Word[] {
  const parts = speechParts(silences, clipSeconds)
  return words.map((word) => {
    const part = parts.find((candidate) => candidate.start < word.end && candidate.end > word.start)
    if (part === undefined) return word
    return { ...word, start: Math.max(word.start, part.start), end: Math.min(word.end, part.end) }
  })
}
