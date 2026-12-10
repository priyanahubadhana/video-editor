import { describe, expect, it } from 'vitest'
import { barsFrame, otherFrame, sceneFrame } from '../testing/punch-frames.ts'
import { punchIn, readJoin, type GreyFrame } from './punch-in.ts'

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

  it('still sees a punch-in under a caption burnt in on top (never zoomed)', () => {
    const captioned = (frame: GreyFrame): GreyFrame => ({ ...frame, pixels: frame.pixels.map((value, i) => (Math.floor(i / frame.width) >= 55 && Math.floor(i / frame.width) < 75 && i % frame.width >= 20 && i % frame.width < 140 ? 245 : value)) })

    expect(punchIn(captioned(sceneFrame()), captioned(sceneFrame(1.18)))).toBeCloseTo(1.18, 2)
  })
})

describe('readJoin', () => {
  it('takes a small punch-in in a pause as a join, but not the same change outside a pause', () => {
    expect([true, false].map((inPause) => readJoin(sceneFrame(), sceneFrame(1.03), inPause)?.punch)).toEqual([expect.closeTo(1.03, 2), undefined])
  })
  it('takes a cut to a new picture as a join anywhere, with no punch-in, and no change at all as none', () => {
    expect(readJoin(sceneFrame(), otherFrame(), false)).toEqual({ punch: undefined })
    expect(readJoin(sceneFrame(), sceneFrame(), true)).toBeUndefined()
  })
})
