import { describe, expect, it } from 'vitest'
import { UserError } from './user-error.ts'
import { applyFixes, parseFixes } from './fixes.ts'

describe('parseFixes', () => {
  it('reads lines of `wrong => right`, skipping # comments and blank lines, lower-casing what to find', () => {
    const text = '# my fixes\r\n\r\nA prompt => the prompt\n  claud=>Claude  \n   # indented comment\n'

    expect(parseFixes(text, 'fixes.txt')).toEqual([
      { wrong: ['a', 'prompt'], right: ['the', 'prompt'] },
      { wrong: ['claud'], right: ['Claude'] },
    ])
  })
})

describe('parseFixes with a bad line', () => {
  it.each([
    ['no arrow', 'ok => fine\nclaud Claude', 'line 2'],
    ['nothing before the arrow', '# c\n\n => Claude', 'line 3'],
    ['nothing after the arrow', 'claud =>', 'line 1'],
    ['two arrows', 'a => b => c', 'line 1'],
    ['a wrong side with no letters or digits', '... => dots', 'line 1'],
    ['a control character', 'a => b\u0000', 'line 1'],
    ['a line that is far too long', `a => ${'b '.repeat(100)}`, 'line 1'],
  ])('fails with exit 1 naming the file and the line for %s', (_what, text, where) => {
    expect.assertions(4)
    try { parseFixes(text, 'my-fixes.txt') } catch (error) {
      expect(error).toBeInstanceOf(UserError)
      expect((error as UserError).exitCode).toBe(1)
      expect((error as UserError).message).toContain(`my-fixes.txt ${where}`)
      expect((error as UserError).message).toContain('wrong => right')
    }
  })
})

describe('parseFixes with punctuation on the left', () => {
  it('refuses a left side that keeps punctuation the words are compared without, naming the line', () => {
    expect.assertions(3)
    try { parseFixes('ok => fine\nc++ => C++', 'my-fixes.txt') } catch (error) {
      expect(error).toBeInstanceOf(UserError)
      expect((error as UserError).exitCode).toBe(1)
      expect((error as UserError).message).toContain('my-fixes.txt line 2')
    }
  })
})

describe('applyFixes', () => {
  it('replaces a heard word with the right one, whole words only, any case, keeping the punctuation around it and its time', () => {
    const words = [
      { text: 'Claud,', start: 0, end: 0.4 }, { text: 'claudette', start: 0.5, end: 1 }, { text: 'CLAUD', start: 1, end: 1.4 },
    ]

    expect(applyFixes(words, parseFixes('claud => Claude', 'f.txt'))).toEqual([
      { text: 'Claude,', start: 0, end: 0.4 }, { text: 'claudette', start: 0.5, end: 1 }, { text: 'Claude', start: 1, end: 1.4 },
    ])
  })
})

describe('applyFixes with phrases', () => {
  it('replaces a phrase with a different number of words, sharing the phrase time among them by letters', () => {
    const words = [
      { text: 'Is', start: 0, end: 0.2 }, { text: 'a', start: 0.2, end: 0.4 }, { text: 'prompt.', start: 0.4, end: 1 },
      { text: 'Fine', start: 1, end: 1.5 },
    ]

    const fixed = applyFixes(words, parseFixes('a prompt => the best prompts', 'f.txt'))
    expect(fixed.map((word) => word.text)).toEqual(['Is', 'the', 'best', 'prompts.', 'Fine'])
    expect(fixed.slice(1, 4).map((word) => [word.start, word.end])).toEqual([[0.2, 0.371429], [0.371429, 0.6], [0.6, 1]])

    expect(applyFixes(words, parseFixes('is a prompt => thing', 'f.txt'))).toEqual([
      { text: 'thing.', start: 0, end: 1 }, { text: 'Fine', start: 1, end: 1.5 },
    ])
  })
})

describe('applyFixes will not join words across a break', () => {
  it('leaves a phrase alone when a sentence ends inside it', () => {
    const words = [{ text: 'a.', start: 0.2, end: 0.4 }, { text: 'Prompt', start: 0.4, end: 1 }]

    expect(applyFixes(words, parseFixes('a prompt => the prompt', 'f.txt'))).toEqual(words)
  })

  it('leaves a phrase alone across a pause of 0.30 s or more, but joins it across a shorter one', () => {
    const slow = [{ text: 'a', start: 0, end: 0.2 }, { text: 'prompt', start: 0.5, end: 1 }]
    const quick = [{ text: 'a', start: 0, end: 0.2 }, { text: 'prompt', start: 0.49, end: 1 }]
    const fixes = parseFixes('a prompt => the prompt', 'f.txt')

    expect(applyFixes(slow, fixes)).toEqual(slow)
    expect(applyFixes(quick, fixes).map((word) => word.text)).toEqual(['the', 'prompt'])
  })
})

describe('applyFixes with accents', () => {
  it('matches a word spelled with a combining accent against a fix typed with a single accented letter', () => {
    const words = [{ text: 'cafe\u0301,', start: 0, end: 0.5 }]

    expect(applyFixes(words, parseFixes('caf\u00e9 => Caf\u00e9', 'f.txt')).map((word) => word.text)).toEqual(['Caf\u00e9,'])
  })
})

describe('applyFixes with an ending in the right side', () => {
  it('does not double the end punctuation when the right side already ends with it', () => {
    const words = [{ text: 'It', start: 0, end: 0.2 }, { text: 'is', start: 0.2, end: 0.4 }, { text: 'ai.', start: 0.4, end: 1 }]

    expect(applyFixes(words, parseFixes('ai => A.I.', 'f.txt')).map((word) => word.text)).toEqual(['It', 'is', 'A.I.'])
  })
})

describe('applyFixes on a filler word', () => {
  it('shows a word the owner asked for, even when it reads like a filler: the replacement is not marked filler', () => {
    const words = [{ text: 'hum,', start: 0, end: 0.5, filler: true as const }]

    expect(applyFixes(words, parseFixes('hum => Hmm', 'f.txt'))).toEqual([{ text: 'Hmm,', start: 0, end: 0.5 }])
  })
})
