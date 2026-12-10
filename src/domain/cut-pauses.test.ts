import { describe, expect, it } from 'vitest'
import { pausesAtCuts } from './cut-pauses.ts'

describe('pausesAtCuts', () => {
  it('gives the length of each silence a cut falls in, within a frame, and not the quiet at the start or end', () => {
    const silences = [{ start: 0, end: 0.2 }, { start: 1, end: 1.4 }, { start: 3, end: 3.12 }, { start: 5, end: 5.06 }, { start: 7, end: 7.5 }, { start: 9.8, end: 10 }]
    // cuts: in the opening quiet, mid-pause, one frame after a pause, in speech, and in the closing quiet
    const cuts = [0.1, 1.2, 3.16, 6, 9.9]

    expect(pausesAtCuts(silences, cuts, { seconds: 10, fps: 25 }).map((pause) => Math.round(pause * 1000) / 1000)).toEqual([0.4, 0.12])
  })
})
