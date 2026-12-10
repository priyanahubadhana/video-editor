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
})
