import { describe, expect, it } from 'vitest'
import { TALK_SECONDS, TALK_SENTENCES, TALK_SILENCES, TALK_WHISPER_WORDS } from '../testing/talk-clip.ts'
import { LATE_LINE_SECONDS, LATE_LINE_SILENCES, LATE_LINE_WHISPER_WORDS } from '../testing/late-line-clip.ts'
import { groupLines } from './caption-lines.ts'
import { fitWordsToSpeech } from './fit-words.ts'

describe('fitWordsToSpeech', () => {
  it('cuts a word that runs on into a silence back to where the speech stops', () => {
    const words = [{ text: 'Product.', start: 1, end: 3 }]

    const fitted = fitWordsToSpeech(words, [{ start: 1.4, end: 5 }], 5)

    expect(fitted).toEqual([{ text: 'Product.', start: 1, end: 1.4 }])
  })

  it('moves a word that starts in a silence up to where the speech begins', () => {
    const words = [{ text: 'Umm', start: 0.4, end: 1.2 }]

    const fitted = fitWordsToSpeech(words, [{ start: 0, end: 1 }], 3)

    expect(fitted).toEqual([{ text: 'Umm', start: 1, end: 1.2 }])
  })

  it('moves a word that lies wholly inside a silence to the end of the speech it trails, with a length from its letters', () => {
    const words = [{ text: 'Product.', start: 3.9, end: 4.4 }]

    const fitted = fitWordsToSpeech(words, [{ start: 3.2, end: 8 }], 8)

    expect(fitted).toEqual([{ text: 'Product.', start: 2.64, end: 3.2 }])
  })

  it('moves a word that lies in a silence before any speech to the start of the first speech', () => {
    const words = [{ text: 'Umm', start: 0.2, end: 0.6 }]

    const fitted = fitWordsToSpeech(words, [{ start: 0, end: 1 }], 3)

    expect(fitted).toEqual([{ text: 'Umm', start: 1, end: 1.21 }])
  })

  it('moves a word in a silence that follows a sentence end to the start of the next speech, not the end of the last', () => {
    const words = [{ text: 'it.', start: 0.6, end: 1.5 }, { text: 'Let', start: 1.5, end: 1.8 }]

    const fitted = fitWordsToSpeech(words, [{ start: 1, end: 3 }], 4)

    expect(fitted).toEqual([{ text: 'it.', start: 0.6, end: 1 }, { text: 'Let', start: 3, end: 3.21 }])
  })

  it('shares the time between words that were squeezed into the same speech, in order and without overlap (gapless whisper-style input)', () => {
    const words = [
      { text: 'a', start: 2, end: 2.5 },
      { text: 'prompt.', start: 2.5, end: 3.81 },
      { text: 'Product.', start: 3.81, end: 5.26 },
    ]

    const fitted = fitWordsToSpeech(words, [{ start: 3.2, end: 8 }], 8)

    expect(fitted[0]).toEqual({ text: 'a', start: 2, end: 2.5 })
    expect(fitted[1]?.start).toBe(2.5)
    expect(fitted[2]?.end).toBe(3.2)
    expect(fitted[2]?.start).toBe(fitted[1]?.end)
    expect(fitted[1]?.end).toBeGreaterThan(2.6)
    expect(fitted[2]?.start).toBeLessThan(3.1)
  })

  it('lets the caption lines break at a pause and leave the screen when the speech stops (gapless whisper-style input)', () => {
    const gapless = [
      { text: 'so', start: 0, end: 0.5 }, { text: 'yes', start: 0.5, end: 3 },
      { text: 'and', start: 3, end: 3.5 }, { text: 'then', start: 3.5, end: 4 },
    ]

    const lines = groupLines(fitWordsToSpeech(gapless, [{ start: 1, end: 3 }], 4))

    expect(lines.map((line) => line.text)).toEqual(['so yes', 'and then'])
    expect(lines[0]?.end).toBe(1)
  })
})

describe('fitWordsToSpeech on the real talk clip', () => {
  it('puts each spoken sentence inside its own stretch of speech and every line off the screen when its speech stops', () => {
    const fitted = fitWordsToSpeech(TALK_WHISPER_WORDS, TALK_SILENCES, TALK_SECONDS)

    const speech = TALK_SILENCES.map((silence, i) => ({ start: TALK_SILENCES[i - 1]?.end ?? 0, end: silence.start }))
    const heardIn = speech.map((part) => fitted.filter((word) => word.start >= part.start && word.end <= part.end + 1e-9).map((word) => word.text).join(' '))
    expect(heardIn.filter((text) => text !== '')).toEqual(TALK_SENTENCES)
    for (const line of groupLines(fitted)) {
      const part = speech.find((candidate) => line.words[0] !== undefined && line.words[0].start >= candidate.start && line.words[0].start < candidate.end)
      expect(part).toBeDefined()
      expect(line.end - (part?.end ?? 0)).toBeLessThanOrEqual(0.3 + 1e-9)
    }
  })
})


describe('fitWordsToSpeech after a long pause (real journey times)', () => {
  it('does not let a word run across the pause into the next sentence', () => {
    const fitted = fitWordsToSpeech(LATE_LINE_WHISPER_WORDS, LATE_LINE_SILENCES, LATE_LINE_SECONDS)

    expect(fitted.find((word) => word.text === 'disappear.')?.end).toBe(15.7009)
  })
})

describe('fitWordsToSpeech first word after a pause (real journey times)', () => {
  it('starts the first word of a sentence where its speech starts', () => {
    const fitted = fitWordsToSpeech(LATE_LINE_WHISPER_WORDS, LATE_LINE_SILENCES, LATE_LINE_SECONDS)

    expect(fitted.find((word) => word.text === 'Thanks')?.start).toBe(16.5789)
  })
})
