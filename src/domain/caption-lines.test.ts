import { describe, expect, it } from 'vitest'
import { spoken } from '../testing/words.ts'
import { groupLines } from './caption-lines.ts'

describe('groupLines', () => {
  it('puts at most 3 words on a line', () => {
    const lines = groupLines(spoken(['one', 'two', 'six', 'ten', 'one', 'two', 'six']))

    expect(lines.map((line) => line.text)).toEqual(['one two six', 'ten one two', 'six'])
  })

  it('starts a new line before a word that would take the line over 22 characters', () => {
    const lines = groupLines(spoken(['wonderful', 'tutorials', 'today']))

    expect(lines.map((line) => line.text)).toEqual(['wonderful tutorials', 'today'])
  })

  it('ends a line after a word that ends a sentence (. ? !)', () => {
    const lines = groupLines(spoken(['Go.', 'Then', 'why?', 'Now', 'wow!', 'ok']))

    expect(lines.map((line) => line.text)).toEqual(['Go.', 'Then why?', 'Now wow!', 'ok'])
  })

  it('breaks at a pause of 0.30 s or more, but not at a shorter one', () => {
    const lines = groupLines([
      { text: 'we', start: 0, end: 0.3 }, { text: 'write', start: 0.5, end: 0.8 }, // 0.20 s gap: stays
      { text: 'the', start: 1.1, end: 1.4 }, // 0.30 s gap: breaks
      { text: 'prompt', start: 1.45, end: 1.9 },
    ])

    expect(lines.map((line) => line.text)).toEqual(['we write', 'the prompt'])
  })

  it('shows each line at least 0.5 s unless the next line starts sooner, and lines never overlap', () => {
    const lines = groupLines([
      { text: 'Hi.', start: 1, end: 1.2 }, // would be held to 1.5, but the next line starts at 1.3
      { text: 'Go.', start: 1.3, end: 1.5 }, // held to 1.8, before the next line
      { text: 'Now', start: 1.9, end: 2.1 },
      { text: 'then.', start: 2.1, end: 2.2 },
      { text: 'End.', start: 5, end: 5.2 },
    ])

    const times = lines.map((line) => [line.start, line.end].map((time) => Math.round(time * 1000) / 1000))
    expect(times).toEqual([[1, 1.3], [1.3, 1.8], [1.9, 2.4], [5, 5.5]])
  })

  it('never holds a line more than 0.3 s past the end of its last word, even a very short one', () => {
    const lines = groupLines([{ text: 'a', start: 1, end: 1.1 }])

    expect(lines[0]?.end).toBeCloseTo(1.4, 9)
  })
})


describe('groupLines with phrases to keep together', () => {
  it('starts a new line before a phrase that would be split, ignoring case and punctuation', () => {
    const words = spoken(['back', 'to', 'Prompt', 'to', 'Product.', 'Thanks'])

    expect(groupLines(words).map((line) => line.text)).toEqual(['back to Prompt', 'to Product.', 'Thanks'])
    expect(groupLines(words, ['prompt to product']).map((line) => line.text)).toEqual(['back to', 'Prompt to Product.', 'Thanks'])
  })

  it('does not keep a phrase together across a sentence end', () => {
    const words = spoken(['Prompt.', 'To', 'product'])

    expect(groupLines(words, ['prompt to product']).map((line) => line.text)).toEqual(['Prompt.', 'To product'])
  })

  it('does not keep a phrase together across a pause of 0.30 s or more', () => {
    const words = [...spoken(['Prompt']), ...spoken(['to', 'product'], { start: 3.1 })]

    expect(groupLines(words, ['prompt to product']).map((line) => line.text)).toEqual(['Prompt', 'to product'])
  })
})

describe('groupLines with limits from the layout', () => {
  it('puts at most 2 words on a line when the limits say 2 words, 14 characters (Shorts)', () => {
    const lines = groupLines(spoken(['one', 'two', 'six', 'ten', 'one']), [], { maxWords: 2, maxCharacters: 14 })

    expect(lines.map((line) => line.text)).toEqual(['one two', 'six ten', 'one'])
  })
})
