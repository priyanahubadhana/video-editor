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
})
