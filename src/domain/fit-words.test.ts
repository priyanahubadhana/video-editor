import { describe, expect, it } from 'vitest'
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

  it('moves a word that lies wholly inside a silence to the nearest speech, keeping its length', () => {
    const words = [{ text: 'Product.', start: 3.9, end: 4.4 }]

    const fitted = fitWordsToSpeech(words, [{ start: 3.2, end: 8 }], 8)

    expect(fitted).toEqual([{ text: 'Product.', start: 2.7, end: 3.2 }])
  })

  it('moves a word that lies wholly in a silence before the speech to the start of that speech', () => {
    const words = [{ text: 'Umm', start: 0.2, end: 0.6 }]

    const fitted = fitWordsToSpeech(words, [{ start: 0, end: 1 }], 3)

    expect(fitted).toEqual([{ text: 'Umm', start: 1, end: 1.4 }])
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
