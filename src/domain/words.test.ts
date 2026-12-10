import { describe, expect, it } from 'vitest'
import { parseWords } from './words.ts'

describe('parseWords', () => {
  it('reads the transcriber JSON into words with times in seconds', () => {
    const json = JSON.stringify([{ text: 'Hey', start: 0.5, end: 0.8 }, { text: 'everyone,', start: 0.9, end: 1.4 }])

    expect(parseWords(json)).toEqual([
      { text: 'Hey', start: 0.5, end: 0.8 },
      { text: 'everyone,', start: 0.9, end: 1.4 },
    ])
  })
})
