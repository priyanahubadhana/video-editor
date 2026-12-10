import { describe, expect, it } from 'vitest'
import { JOIN_FADE_SECONDS, planRender } from './plan-render.ts'

describe('planRender', () => {
  const parts = [{ start: 0, end: 1 }, { start: 2, end: 3 }, { start: 4, end: 5 }]

  it('fades at every join but not at the first or last edge of the output', () => {
    const plan = planRender(parts, { fps: 25 })

    expect(plan.fps).toBe(25)
    expect(plan.segments).toEqual([
      { start: 0, end: 1, fadeInSeconds: 0, fadeOutSeconds: JOIN_FADE_SECONDS },
      { start: 2, end: 3, fadeInSeconds: JOIN_FADE_SECONDS, fadeOutSeconds: JOIN_FADE_SECONDS },
      { start: 4, end: 5, fadeInSeconds: JOIN_FADE_SECONDS, fadeOutSeconds: 0 },
    ])
  })
})
