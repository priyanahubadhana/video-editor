import { describe, expect, it } from 'vitest'
import { chooseTitle } from './thumb-title.ts'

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
