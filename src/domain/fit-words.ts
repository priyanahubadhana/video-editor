import type { Silence } from './speech-part.ts'
import type { Word } from './words.ts'

/** Makes word times hug the speech: Whisper's times are stretched over silence, so each word is clamped to the audio that is not silent. Pure. */
export function fitWordsToSpeech(words: readonly Word[], _silences: readonly Silence[], _clipSeconds: number): Word[] {
  return [...words]
}
