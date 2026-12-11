import { describe, expect, it } from 'vitest'
import { chooseTitle } from './thumb-title.ts'

describe('chooseTitle with --title', () => {
  it('uses the title as given, with stray spaces tidied', () => {
    expect(chooseTitle('  Stop   wasting time ', [])).toBe('Stop wasting time')
  })
})
