import { describe, expect, it } from 'vitest'
import { planZoom } from './zoom-plan.ts'

const settings = { strength: 1.12, focus: { x: 0.5, y: 0.4 } }
/** Parts of the given lengths (the source times do not matter to the plan; only the lengths do). */
const partsOf = (...lengths: number[]) => lengths.map((length, i) => ({ start: i * 100, end: i * 100 + length }))

describe('planZoom', () => {
  it('alternates no zoom and the strength at each join, in output seconds', () => {
    const plan = planZoom(partsOf(2, 3, 2.5), settings)

    expect(plan.stretches).toEqual([
      { start: 0, end: 2, from: 1, to: 1 },
      { start: 2, end: 5, from: 1.12, to: 1.12 },
      { start: 5, end: 7.5, from: 1, to: 1 },
    ])
  })

  it('lets a part under one second keep the zoom of the part before it', () => {
    const plan = planZoom(partsOf(2, 0.5, 3, 0.75, 1), settings)

    expect(plan.stretches).toEqual([
      { start: 0, end: 2.5, from: 1, to: 1 },
      { start: 2.5, end: 6.25, from: 1.12, to: 1.12 },
      { start: 6.25, end: 7.25, from: 1, to: 1 },
    ])
  })

  it('pushes a part over 6 seconds in by 3% of its own zoom, and leaves a 6 second part still', () => {
    const plan = planZoom(partsOf(6, 7, 8, 6.5), settings)

    expect(plan.stretches).toEqual([
      { start: 0, end: 6, from: 1, to: 1 },
      { start: 6, end: 13, from: 1.12, to: 1.12 * 1.03 },
      { start: 13, end: 21, from: 1, to: 1.03 },
      { start: 21, end: 27.5, from: 1.12, to: 1.12 * 1.03 },
    ])
  })

  it('plans no zoom at all for strength 1: no punch-in and no push, even on a long part', () => {
    const plan = planZoom(partsOf(7, 8, 2), { strength: 1, focus: settings.focus })

    expect(plan.stretches).toEqual([{ start: 0, end: 17, from: 1, to: 1 }])
  })

  it('never eases across a join: a 7 s part followed by a 0.5 s part pushes only the 7 s part', () => {
    const plan = planZoom(partsOf(2, 7, 0.5), settings)

    expect(plan.stretches).toEqual([
      { start: 0, end: 2, from: 1, to: 1 },
      { start: 2, end: 9, from: 1.12, to: 1.12 * 1.03 },
      { start: 9, end: 9.5, from: 1.12 * 1.03, to: 1.12 * 1.03 },
    ])
  })

  it('does not push two short parts that only add up past 6 seconds (5.5 s + 0.75 s)', () => {
    const plan = planZoom(partsOf(2, 5.5, 0.75), settings)

    expect(plan.stretches).toEqual([
      { start: 0, end: 2, from: 1, to: 1 },
      { start: 2, end: 8.25, from: 1.12, to: 1.12 },
    ])
  })
})
