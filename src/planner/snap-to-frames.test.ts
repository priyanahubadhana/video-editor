import { describe, expect, it } from 'vitest'
import { snapToFrames } from './snap-to-frames.ts'

describe('snapToFrames', () => {
  it('moves every edge to the nearest frame boundary', () => {
    // 25 fps: frame = 0.04 s
    expect(snapToFrames([{ start: 0.13, end: 1.12 }], { fps: 25, clipSeconds: 10 })).toEqual([{ start: 0.12, end: 1.12 }])
  })

  it('never ends a part past the clip end', () => {
    // clip is 6.03 s long; 6.03 rounds up to frame 6.04, which is past the end
    const [part] = snapToFrames([{ start: 1, end: 6.03 }], { fps: 25, clipSeconds: 6.03 })
    expect(part?.end).toBeLessThanOrEqual(6.03)
  })

  it('gives audio and video the same edges: a snapped edge is a whole number of frames', () => {
    const [part] = snapToFrames([{ start: 0.31, end: 2.77 }], { fps: 25, clipSeconds: 10 })
    expect((part?.start ?? 0) * 25).toBeCloseTo(Math.round((part?.start ?? 0) * 25), 9)
    expect((part?.end ?? 0) * 25).toBeCloseTo(Math.round((part?.end ?? 0) * 25), 9)
  })

  it('drops a part that collapses to zero frames', () => {
    expect(snapToFrames([{ start: 1.01, end: 1.015 }], { fps: 25, clipSeconds: 10 })).toEqual([])
  })

  it('merges two parts that touch after snapping', () => {
    // 1.12 -> 1.12 and 1.13 -> 1.12: no gap left, so one part
    expect(snapToFrames([{ start: 0, end: 1.12 }, { start: 1.13, end: 3 }], { fps: 25, clipSeconds: 3 })).toEqual([{ start: 0, end: 3 }])
  })
})
