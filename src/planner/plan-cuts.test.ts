import { describe, expect, it } from 'vitest'
import { planCuts } from './plan-cuts.ts'
import { NORMAL_SETTINGS, PUNCHY_SETTINGS } from '../settings.ts'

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

  it('drops a 0.1 s bump between two silences', () => {
    // speech 0-1, silence 1-2, bump 2-2.1, silence 2.1-3, speech 3-4
    const silences = [{ start: 1, end: 2 }, { start: 2.1, end: 3 }]
    expect(planCuts(4, silences, NORMAL_SETTINGS)).toEqual([
      { start: 0, end: 1.12 },
      { start: 2.88, end: 4 },
    ])
  })

  it('punchy keeps less padding than normal', () => {
    const silences = [{ start: 1, end: 3 }]
    expect(planCuts(4, silences, PUNCHY_SETTINGS)).toEqual([
      { start: 0, end: 1.06 },
      { start: 2.94, end: 4 },
    ])
  })

  it.each([
    ['everything is silent', 3, [{ start: 0, end: 3 }], []],
    ['there is silence at the very start', 4, [{ start: 0, end: 1 }], [{ start: 0.88, end: 4 }]],
    ['there is silence at the very end', 4, [{ start: 3, end: 4 }], [{ start: 0, end: 3.12 }]],
  ])('when %s, keeps only the padded speech', (_name, clipSeconds, silences, expected) => {
    expect(planCuts(clipSeconds, silences, NORMAL_SETTINGS)).toEqual(expected)
  })
})
