import { describe, expect, it } from 'vitest'
import { UserError } from './user-error.ts'
import { markFillers, parseWords } from './words.ts'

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

describe('parseWords text safety', () => {
  it('collapses every whitespace run, newlines included, to one space so a word can never start a new line', () => {
    const json = JSON.stringify([{ text: 'a\nDialogue: 0,0:00:00.00\r\n  b\t c', start: 0, end: 1 }])

    expect(parseWords(json).map((word) => word.text)).toEqual(['a Dialogue: 0,0:00:00.00 b c'])
  })

  it.each([['an escape', 'a\u001bb'], ['a null', 'a\u0000b'], ['a delete', 'a\u007fb']])('fails with exit 2 for a word holding %s', (_name, text) => {
    expect(() => parseWords(JSON.stringify([{ text, start: 0, end: 1 }]))).toThrow(UserError)
  })
})

describe('markFillers', () => {
  it('marks um, uh, umm, erm and hmm (any case, with punctuation) as filler and leaves real words alone', () => {
    const words = ['Umm.', 'so', 'uh,', 'Erm', 'HMM?', 'um', 'human', 'summer', 'Ahem'].map((text, i) => ({ text, start: i, end: i + 0.5 }))

    expect(markFillers(words).map((word) => word.filler === true)).toEqual([true, false, true, true, true, true, false, false, false])
    expect(markFillers(words).map((word) => word.text)).toEqual(words.map((word) => word.text))
  })
})
