import { describe, expect, it } from 'vitest'
import { BRAND } from './brand-art.ts'
import { UserError } from './user-error.ts'
import { layoutThumbnail, type Cutout, type Rect } from './thumb-layout.ts'

const CUTOUT: Cutout = { href: 'data:image/png;base64,AAAA', width: 900, height: 1000 }

const inside = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height

describe('layoutThumbnail', () => {
  it('puts a two-line title in one painted box inside the left area, at 128 px when it fits', () => {
    const { geometry } = layoutThumbnail(['Claude edits', 'my videos'], CUTOUT, 1)
    expect(geometry.width).toBe(1280)
    expect(geometry.height).toBe(720)
    expect(geometry.boxes).toHaveLength(1)
    const [box] = geometry.boxes
    expect(box?.lines.map((line) => line.text)).toEqual(['Claude edits', 'my videos'])
    expect(box?.fontSize).toBe(128)
    expect(box !== undefined && inside(box, geometry.titleArea)).toBe(true)
    expect(geometry.titleArea.x + geometry.titleArea.width).toBeLessThanOrEqual(geometry.width / 2 + 120)
  })
  it('shrinks a wide title below 128 px, not under 116, so each line fits its box', () => {
    const { geometry } = layoutThumbnail(['Something Huge', 'is here'], CUTOUT, 1)
    const [box] = geometry.boxes
    expect(box?.fontSize).toBeLessThan(128)
    expect(box?.fontSize).toBeGreaterThanOrEqual(116)
    for (const line of box?.lines ?? []) expect(line.width).toBeLessThanOrEqual((box?.width ?? 0) - 2 * 30)
    expect(box !== undefined && inside(box, geometry.titleArea)).toBe(true)
  })
  it('refuses, in a plain sentence, a title that does not fit even at 116 px', () => {
    const refuse = (): unknown => layoutThumbnail(['Weekend Workflow', 'wins'], CUTOUT, 1)
    expect(refuse).toThrow(UserError)
    expect(refuse).toThrow(/does not fit/)
  })
  it('puts the cutout on the right, on a lavender wash for variant 1 and a pink wash for variant 2', () => {
    const washes = ([1, 2] as const).map((variant) => {
      const { geometry } = layoutThumbnail(['Claude edits', 'my videos'], CUTOUT, variant)
      expect(geometry.cutout.x).toBeGreaterThanOrEqual(geometry.width / 2)
      expect(geometry.cutout.height).toBeGreaterThan(geometry.height / 2)
      expect(inside(geometry.cutout, { x: 0, y: 0, width: geometry.width, height: geometry.height })).toBe(true)
      expect(geometry.cutout.width / geometry.cutout.height).toBeCloseTo(CUTOUT.width / CUTOUT.height, 2)
      return geometry.wash
    })
    expect(washes).toEqual([BRAND.lavender, BRAND.pink])
  })
})
