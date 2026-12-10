import { describe, expect, it } from 'vitest'
import { planCuts } from './plan-cuts.ts'
import { NORMAL_SETTINGS } from '../settings.ts'

describe('planCuts', () => {
  it('keeps the whole clip as one speech part when there are no silences', () => {
    expect(planCuts(10, [], NORMAL_SETTINGS)).toEqual([{ start: 0, end: 10 }])
  })
})
