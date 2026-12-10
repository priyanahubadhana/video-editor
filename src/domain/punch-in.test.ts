import { describe, expect, it } from 'vitest'
import { otherFrame, sceneFrame } from '../testing/punch-frames.ts'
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
})
