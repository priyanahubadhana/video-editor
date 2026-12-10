import { describe, expect, it } from 'vitest'
import { planCuts } from './plan-cuts.ts'
import { NORMAL_SETTINGS } from '../settings.ts'

describe('planCuts', () => {
  it('keeps the whole clip as one speech part when there are no silences', () => {
    expect(planCuts(10, [], NORMAL_SETTINGS)).toEqual([{ start: 0, end: 10 }])
  })

  it('removes a middle silence but keeps padding on both sides', () => {
    // 1 s speech, 2 s silence (1-3), 1 s speech; padding 0.12
    expect(planCuts(4, [{ start: 1, end: 3 }], NORMAL_SETTINGS)).toEqual([
      { start: 0, end: 1.12 },
      { start: 2.88, end: 4 },
    ])
  })
})
