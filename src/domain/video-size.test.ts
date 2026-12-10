import { describe, expect, it } from 'vitest'
import { evenSize } from './video-size.ts'

describe('evenSize', () => {
  it('trims one pixel off an odd width and an odd height', () => {
    expect(evenSize({ width: 1081, height: 1921 })).toEqual({ width: 1080, height: 1920 })
  })
})
