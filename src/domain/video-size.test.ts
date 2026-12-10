import { describe, expect, it } from 'vitest'
import { evenSize, trimNote } from './video-size.ts'

describe('evenSize', () => {
  it('trims one pixel off an odd width and an odd height', () => {
    expect(evenSize({ width: 1081, height: 1921 })).toEqual({ width: 1080, height: 1920 })
  })
})

describe('trimNote', () => {
  it('says nothing for an even size and the trim sentence for an odd one', () => {
    expect(trimNote({ width: 1080, height: 1920 })).toBe('')
    expect(trimNote({ width: 853, height: 480 })).toBe('trimmed 1 px to an even size')
  })
})
