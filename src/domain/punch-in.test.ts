import { describe, expect, it } from 'vitest'
import { barsFrame, otherFrame, sceneFrame } from '../testing/punch-frames.ts'
import { punchIn } from './punch-in.ts'

describe('punchIn', () => {
  it('finds how much closer the picture after a cut is', () => {
    expect(punchIn(sceneFrame(), sceneFrame(1.12))).toBeCloseTo(1.12, 2)
  })

  it('gives no punch-in for a cut to another picture, or for no change at all', () => {
    expect(punchIn(sceneFrame(), otherFrame())).toBeUndefined()
    expect(punchIn(sceneFrame(), sceneFrame())).toBeUndefined()
  })

  it('counts a punch-out the same as a punch-in, and not a drift under 1%', () => {
    expect(punchIn(sceneFrame(1.18), sceneFrame())).toBeCloseTo(1.18, 2)
    expect(punchIn(sceneFrame(), sceneFrame(1.008))).toBeUndefined()
  })

  it('reads a small punch-in on hard edges within a tenth of the zoom (6% as 5.4% to 6.6%)', () => {
    // bars with hard edges, as in a real reference; sampling every other pixel read 6% as 7% here
    expect(Math.abs((punchIn(barsFrame(), barsFrame(1.06)) ?? NaN) - 1.06)).toBeLessThan(0.006)
  })
})
