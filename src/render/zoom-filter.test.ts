import { describe, expect, it } from 'vitest'
import { zoomFilter } from './zoom-filter.ts'

const plan = { strength: 1.12, focus: { x: 0.5, y: 0.4 }, stretches: [{ start: 0, end: 1, from: 1, to: 1 }, { start: 1, end: 3, from: 1.12, to: 1.12 }] }

describe('zoomFilter', () => {
  it('is one straight perspective filter switched on the zoomed frames, with no split or overlay that would resample every frame', () => {
    const filter = zoomFilter(plan, 25)

    expect(filter).not.toMatch(/split|overlay/)
    expect(filter).toContain("enable='between(n,25,74)'")
  })
})
