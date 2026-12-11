import { describe, expect, it } from 'vitest'
import { spoken } from '../testing/words.ts'
import { chooseTitle, splitTitle } from './thumb-title.ts'

describe('chooseTitle with --title', () => {
  it('uses the title as given, with stray spaces tidied', () => {
    expect(chooseTitle('  Stop   wasting time ', [])).toBe('Stop wasting time')
  })
})

describe('chooseTitle refusing a title', () => {
  it('refuses more than 4 words with a plain sentence and exit 1', () => {
    expect(() => chooseTitle('One two three four five', [])).toThrowError(
      expect.objectContaining({ exitCode: 1, message: expect.stringContaining('4 words') }),
    )
  })
})

describe('chooseTitle with a line that is too long', () => {
  it('refuses a title that cannot be set in two lines of at most 14 characters, saying so plainly', () => {
    expect(() => chooseTitle('Procrastination destroys everything', [])).toThrowError(
      expect.objectContaining({ exitCode: 1, message: expect.stringContaining('14 characters') }),
    )
  })
})

describe('chooseTitle with a long word and short ones', () => {
  it('accepts a title when some way of breaking it into two lines fits', () => {
    expect(chooseTitle('Productivity is key', [])).toBe('Productivity is key')
  })
})

describe('splitTitle', () => {
  it('splits a title into two parts of the most even length, never in the middle of a word', () => {
    expect(splitTitle('Productivity is key')).toEqual(['Productivity', 'is key'])
  })
})

describe('chooseTitle without --title', () => {
  it('takes the 3 most-said words, ties to the one said first, and shows them in the order they were first spoken', () => {
    const words = spoken(['video', 'editing', 'editing', 'video', 'tools', 'tools', 'tools', 'camera'])

    expect(chooseTitle(undefined, words)).toBe('video editing tools')
  })
})

describe('chooseTitle without --title, with filler talk', () => {
  it('leaves out fillers and stop words, whatever the case or punctuation', () => {
    const words = spoken(['Um,', 'the', 'The', 'and', 'um', 'umm', 'to', 'is', 'you', 'prompt.', 'Prompt', 'matters,', 'matters', 'product!'])

    expect(chooseTitle(undefined, words)).toBe('prompt matters product')
  })
})

describe('chooseTitle without --title and nothing to take', () => {
  it('asks for --title in a plain sentence when the transcript has no content words', () => {
    expect(() => chooseTitle(undefined, spoken(['um', 'the', 'and']))).toThrowError(
      expect.objectContaining({ exitCode: 1, message: expect.stringContaining('--title') }),
    )
  })
})

describe('chooseTitle without --title and long words', () => {
  it('skips words too long for a line, so the made title always fits', () => {
    const words = spoken(['internationalization', 'internationalization', 'code', 'tests'])

    expect(chooseTitle(undefined, words)).toBe('code tests')
  })
})
