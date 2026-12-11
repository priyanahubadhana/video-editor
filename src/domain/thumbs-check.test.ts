import { describe, expect, it } from 'vitest'
import { thumbsCheck } from './thumbs-check.ts'
import type { Rect } from './thumb-layout.ts'

const THUMBS = [1, 2, 3].map((n) => ({ href: `data:image/png;base64,THUMB${n}`, width: 1280, height: 720 }))

const inside = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height

describe('thumbsCheck', () => {
  it('shows all three thumbnails on a white page, once at home-page size and once at phone size, each 16:9 and in order', () => {
    const check = thumbsCheck(THUMBS)
    const page = { x: 0, y: 0, width: check.width, height: check.height }

    expect(check.svg).toMatch(/<rect[^>]*fill="#FFFFFF"/)
    expect(check.home).toHaveLength(3)
    expect(check.phone).toHaveLength(3)
    for (const place of [...check.home, ...check.phone]) {
      expect(inside(place, page)).toBe(true)
      expect(place.width / place.height).toBeCloseTo(16 / 9, 2)
    }
    for (const place of check.home) expect(place.width).toBeGreaterThanOrEqual(360)
    for (const place of check.phone) expect(place.width).toBeLessThanOrEqual(200)
    const order = [1, 2, 3].map((n) => check.svg.indexOf(`THUMB${n}`))
    expect(order.every((at) => at >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })
})
