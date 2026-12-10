import type { Silence } from '../domain/speech-part.ts'
import type { Word } from '../domain/words.ts'

/** What whisper.cpp (base.en, max_len 1) heard in the real 20 s talk clip, untouched: each word starts where the one before ends and the last word of a sentence runs on over the silence after it. */
export const TALK_WHISPER_WORDS: readonly Word[] = [
  { text: 'Hey', start: 0.23, end: 0.34 },
  { text: 'everyone,', start: 0.34, end: 1.46 },
  { text: 'welcome', start: 1.46, end: 2.25 },
  { text: 'back', start: 2.25, end: 2.7 },
  { text: 'to', start: 2.7, end: 3.02 },
  { text: 'Prompt', start: 3.02, end: 3.59 },
  { text: 'to', start: 3.59, end: 3.81 },
  { text: 'Product.', start: 3.81, end: 5.26 },
  { text: 'Today', start: 5.26, end: 5.35 },
  { text: 'I', start: 5.35, end: 5.42 },
  { text: 'will', start: 5.42, end: 5.7 },
  { text: 'show', start: 5.7, end: 5.98 },
  { text: 'you', start: 5.98, end: 6.19 },
  { text: 'how', start: 6.19, end: 6.4 },
  { text: 'to', start: 6.4, end: 6.54 },
  { text: 'build', start: 6.54, end: 6.91 },
  { text: 'an', start: 6.91, end: 7.07 },
  { text: 'app', start: 7.07, end: 7.24 },
  { text: 'with', start: 7.24, end: 7.51 },
  { text: 'AI.', start: 7.51, end: 8.15 },
  { text: 'First', start: 8.15, end: 8.53 },
  { text: 'we', start: 8.53, end: 8.78 },
  { text: 'write', start: 8.78, end: 9.41 },
  { text: 'a', start: 9.41, end: 9.49 },
  { text: 'prompt.', start: 9.49, end: 12.0 },
  { text: 'Umm.', start: 12.0, end: 14.44 },
  { text: 'Then', start: 14.44, end: 14.71 },
  { text: 'we', start: 14.71, end: 15.02 },
  { text: 'test', start: 15.02, end: 15.03 },
  { text: 'it', start: 15.03, end: 15.52 },
  { text: 'and', start: 15.52, end: 15.83 },
  { text: 'we', start: 15.83, end: 16.03 },
  { text: 'ship', start: 16.03, end: 16.44 },
  { text: 'it.', start: 16.44, end: 17.26 },
  { text: 'Let', start: 17.26, end: 17.5 },
  { text: 'us', start: 17.5, end: 17.95 },
  { text: 'get', start: 17.95, end: 18.33 },
  { text: 'started.', start: 18.33, end: 20.0 },
]

/** The silences ffmpeg silencedetect (-35 dB, d=0.2) finds in the same clip. */
export const TALK_SILENCES: readonly Silence[] = [
  { start: 0, end: 0.2165 }, { start: 3.041, end: 5.22371 }, { start: 7.31912, end: 8.13252 }, { start: 9.58604, end: 12.5801 },
  { start: 12.8912, end: 14.5369 }, { start: 16.2354, end: 17.5717 }, { start: 18.8099, end: 20.4538 },
]

export const TALK_SECONDS = 20.4538

/** The sentences as they are really spoken, one per stretch of speech (the clip is a recording of this script). */
export const TALK_SENTENCES: readonly string[] = [
  'Hey everyone, welcome back to Prompt to Product.',
  'Today I will show you how to build an app with AI.',
  'First we write a prompt.',
  'Umm.',
  'Then we test it and we ship it.',
  'Let us get started.',
]
