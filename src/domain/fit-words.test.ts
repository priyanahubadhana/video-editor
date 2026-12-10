import { describe, expect, it } from 'vitest'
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
})
