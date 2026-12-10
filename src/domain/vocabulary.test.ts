import { describe, expect, it } from 'vitest'
import { parseVocabulary } from './vocabulary.ts'

describe('parseVocabulary', () => {
  it('reads one word or phrase per line, skipping # comments and blank lines, trimming and squeezing spaces', () => {
    const text = '# names\r\n\r\nPydantic\n  Matt   Pocock \n   # note\nClaude Code\n'

    expect(parseVocabulary(text, 'words.txt')).toEqual(['Pydantic', 'Matt Pocock', 'Claude Code'])
  })
})
