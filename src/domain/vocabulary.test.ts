import { describe, expect, it } from 'vitest'
import { UserError } from './user-error.ts'
import { parseVocabulary } from './vocabulary.ts'

describe('parseVocabulary', () => {
  it('reads one word or phrase per line, skipping # comments and blank lines, trimming and squeezing spaces', () => {
    const text = '# names\r\n\r\nPydantic\n  Matt   Pocock \n   # note\nClaude Code\n'

    expect(parseVocabulary(text, 'words.txt')).toEqual(['Pydantic', 'Matt Pocock', 'Claude Code'])
  })
})

describe('parseVocabulary with a bad file', () => {
  it.each([
    ['a control character', 'Claude\n\u0000PK\u0003', 'line 2'],
    ['a line that is far too long', `ok\n${'word '.repeat(60)}`, 'line 2'],
    ['more than 100 words', Array.from({ length: 101 }, (_, i) => `word${i}`).join('\n'), 'line 101'],
  ])('fails with exit 1 naming the file and the line for %s', (_what, text, where) => {
    expect.assertions(3)
    try { parseVocabulary(text, 'my-words.txt') } catch (error) {
      expect(error).toBeInstanceOf(UserError)
      expect((error as UserError).exitCode).toBe(1)
      expect((error as UserError).message).toContain(`my-words.txt ${where}`)
    }
  })
})

describe('parseVocabulary total length', () => {
  it('fails naming the line where the words pass 1000 characters in all, since Whisper only takes a short prompt', () => {
    const text = Array.from({ length: 30 }, (_, i) => `${String(i).padStart(2, '0')}${'x'.repeat(48)}`).join('\n')

    expect(() => parseVocabulary(text, 'my-words.txt')).toThrow(/my-words\.txt line 21: .*1000 characters/)
  })
})
