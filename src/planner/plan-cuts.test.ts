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

  it('never pads below 0 or past the clip end', () => {
    // silence 0-0.05 at the start, speech 0.05-3.95, silence 3.95-4 at the end
    expect(planCuts(4, [{ start: 0, end: 0.05 }, { start: 3.95, end: 4 }], NORMAL_SETTINGS)).toEqual([
      { start: 0, end: 4 },
    ])
  })

  it('merges speech parts that touch after padding', () => {
    // 0.2 s silence: padding 0.12 each side overlaps, so one part remains
    expect(planCuts(4, [{ start: 1, end: 1.2 }], NORMAL_SETTINGS)).toEqual([{ start: 0, end: 4 }])
  })
})
