import { describe, expect, it } from 'vitest'
import { UserError } from './user-error.ts'
import { parseWords } from './words.ts'

describe('parseWords', () => {
  it('reads the transcriber JSON into words with times in seconds', () => {
    const json = JSON.stringify([{ text: 'Hey', start: 0.5, end: 0.8 }, { text: 'everyone,', start: 0.9, end: 1.4 }])

    expect(parseWords(json)).toEqual([
      { text: 'Hey', start: 0.5, end: 0.8 },
      { text: 'everyone,', start: 0.9, end: 1.4 },
    ])
  })

  it.each([
    ['not json at all', 'Hello there'],
    ['an object instead of a list', '{"words":[]}'],
    ['a word with no text', '[{"start":0,"end":1}]'],
    ['a word with a time that is not a number', '[{"text":"Hi","start":"0","end":1}]'],
    ['a word that ends before it starts', '[{"text":"Hi","start":2,"end":1}]'],
    ['words out of order', '[{"text":"a","start":2,"end":3},{"text":"b","start":1,"end":1.5}]'],
  ])('fails with a plain sentence and exit 2 for %s', (_name, output) => {
    expect.assertions(3)
    try { parseWords(output) } catch (error) {
      expect(error).toBeInstanceOf(UserError)
      expect((error as UserError).exitCode).toBe(2)
      expect((error as UserError).message).toMatch(/^The transcriber gave an answer I cannot read/)
    }
  })
})
