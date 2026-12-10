import { describe, expect, it } from 'vitest'
import { fitWordsToSpeech } from './fit-words.ts'

describe('fitWordsToSpeech', () => {
  it('cuts a word that runs on into a silence back to where the speech stops', () => {
    const words = [{ text: 'Product.', start: 1, end: 3 }]

    const fitted = fitWordsToSpeech(words, [{ start: 1.4, end: 5 }], 5)

    expect(fitted).toEqual([{ text: 'Product.', start: 1, end: 1.4 }])
  })
})
