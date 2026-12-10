import type { Silence } from '../domain/speech-part.ts'
import type { Word } from '../domain/words.ts'

/** The end of the verify journey's stand-in talk (10 Dec, run 2026-12-10T19-28-22): whisper's words as heard, "disappear." stretched across the 0.88 s pause before "Thanks". */
export const LATE_LINE_WHISPER_WORDS: readonly Word[] = [
  { text: 'Then', start: 13.6267, end: 13.7778 },
  { text: 'the', start: 13.7778, end: 13.891125 },
  { text: 'quiet', start: 13.891125, end: 14.08 },
  { text: 'parts', start: 14.08, end: 14.53 },
  { text: 'just', start: 14.53, end: 14.89 },
  { text: 'disappear.', start: 14.89, end: 16.81 },
  { text: 'Thanks', start: 16.81, end: 17.05 },
  { text: 'for', start: 17.05, end: 17.58 },
  { text: 'watching.', start: 17.58, end: 17.7535 },
]

/** What silencedetect (-35 dB, 0.2 s) found there: the speech runs 13.6267 to 15.7009, then 16.5789 to 17.7535. */
export const LATE_LINE_SILENCES: readonly Silence[] = [
  { start: 11.7504, end: 13.6267 }, { start: 15.7009, end: 16.5789 }, { start: 17.7535, end: 18.56 },
]

export const LATE_LINE_SECONDS = 18.56
