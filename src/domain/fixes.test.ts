import { describe, expect, it } from 'vitest'
import { parseFixes } from './fixes.ts'

describe('parseFixes', () => {
  it('reads lines of `wrong => right`, skipping # comments and blank lines, lower-casing what to find', () => {
    const text = '# my fixes\r\n\r\nA prompt => the prompt\n  claud=>Claude  \n   # indented comment\n'

    expect(parseFixes(text, 'fixes.txt')).toEqual([
      { wrong: ['a', 'prompt'], right: ['the', 'prompt'] },
      { wrong: ['claud'], right: ['Claude'] },
    ])
  })
})
