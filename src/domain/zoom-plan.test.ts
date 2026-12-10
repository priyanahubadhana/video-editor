import { describe, expect, it } from 'vitest'
import { planZoom } from './zoom-plan.ts'

const settings = { strength: 1.12, focus: { x: 0.5, y: 0.4 } }
/** Parts of the given lengths (the source times do not matter to the plan; only the lengths do). */
const partsOf = (...lengths: number[]) => lengths.map((length, i) => ({ start: i * 100, end: i * 100 + length }))

describe('planZoom', () => {
  it('alternates no zoom and the strength at each join, in output seconds', () => {
    const plan = planZoom(partsOf(2, 3, 2.5), settings)

    expect(plan.segments).toEqual([
      { start: 0, end: 2, from: 1, to: 1 },
      { start: 2, end: 5, from: 1.12, to: 1.12 },
      { start: 5, end: 7.5, from: 1, to: 1 },
    ])
  })
})
