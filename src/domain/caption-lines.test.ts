import { describe, expect, it } from 'vitest'
import { spoken } from '../testing/words.ts'
import { groupLines } from './caption-lines.ts'

describe('groupLines', () => {
  it('puts at most 3 words on a line', () => {
    const lines = groupLines(spoken(['one', 'two', 'six', 'ten', 'one', 'two', 'six']))

    expect(lines.map((line) => line.text)).toEqual(['one two six', 'ten one two', 'six'])
  })
})
