import { describe, expect, it } from 'vitest'
import { BRAND } from './brand-art.ts'
import { contrastRatio } from './colour.ts'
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
  it('variant 3 is the two-box template: one part per box, the second lower and further right, on a pink wash', () => {
    const { geometry } = layoutThumbnail(['1 prompt', 'a full app'], CUTOUT, 3)
    expect(geometry.boxes.map((box) => box.lines.map((line) => line.text))).toEqual([['1 prompt'], ['a full app']])
    const [first, second] = geometry.boxes
    if (first === undefined || second === undefined) throw new Error('two boxes expected')
    for (const box of [first, second]) expect(inside(box, geometry.titleArea)).toBe(true)
    expect(second.y).toBeGreaterThanOrEqual(first.y + first.height)
    expect(second.x + second.width).toBeGreaterThan(first.x + first.width)
    expect(geometry.cutout.x).toBeGreaterThanOrEqual(geometry.titleArea.x + geometry.titleArea.width)
    expect(geometry.wash).toBe(BRAND.pink)
  })
  it('keeps the bottom-right 140x60 corner clear of every title box, in every variant', () => {
    const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
    for (const variant of [1, 2, 3] as const) {
      for (const parts of [['Claude edits', 'my videos'], ['Wonderful Maps', 'Wonderful Maps'], ['Hi']]) {
        const { geometry } = layoutThumbnail(parts, CUTOUT, variant)
        expect(geometry.clearCorner).toEqual({ x: 1140, y: 660, width: 140, height: 60 })
        for (const box of geometry.boxes) expect(overlaps(box, geometry.clearCorner)).toBe(false)
      }
    }
  })
  it('stands the cutout on the bottom edge so the person ends left of the clear corner (12 px margin), never cut by it, in every variant', () => {
    for (const variant of [1, 2, 3] as const) {
      for (const cutout of [CUTOUT, { ...CUTOUT, width: 1200, height: 800 }]) {
        const { geometry } = layoutThumbnail(['Claude edits', 'my videos'], cutout, variant)
        expect(geometry.cutout.x + geometry.cutout.width).toBeLessThanOrEqual(geometry.clearCorner.x - 12)
        expect(geometry.cutout.y + geometry.cutout.height).toBeCloseTo(geometry.height, 6)
      }
      // still a big person: at least 300 px tall for a head-and-shoulders cutout
      expect(layoutThumbnail(['Claude edits', 'my videos'], CUTOUT, variant).geometry.cutout.height).toBeGreaterThanOrEqual(300)
    }
  })
  it('variant 3 keeps the second box close to the first for a short title, so the person gets the room (at least 420 px tall)', () => {
    const { geometry } = layoutThumbnail(['1 prompt', 'a full app'], CUTOUT, 3)
    expect(geometry.cutout.height).toBeGreaterThanOrEqual(420)
    expect(geometry.cutout.x).toBeGreaterThanOrEqual(geometry.titleArea.x + geometry.titleArea.width)
  })
  it('variants 1 and 2 keep the person big beside a wide title box (at least 480 px tall); the box is drawn over the cutout, never under it', () => {
    for (const variant of [1, 2] as const) {
      const { geometry, svg } = layoutThumbnail(['Something Huge', 'is here'], CUTOUT, variant)
      expect(geometry.cutout.height).toBeGreaterThanOrEqual(480)
      expect(svg.indexOf(CUTOUT.href)).toBeLessThan(svg.indexOf('>S</tspan>'))
    }
  })
  it('writes every title in a colour that reads on its box (contrast at least 4.5:1)', () => {
    // The box's fill is its pastel at full strength; on the lighter cream paper it shows lighter still, so this is the worst case.
    for (const variant of [1, 2, 3] as const) {
      for (const box of layoutThumbnail(['Claude edits', 'my videos'], CUTOUT, variant).geometry.boxes) {
        expect(contrastRatio(box.text, box.fill)).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
  it('draws the same picture every time for the same input (the brush wobble is seeded)', () => {
    const draw = (): string => layoutThumbnail(['Claude edits', 'my videos'], CUTOUT, 1).svg
    expect(draw()).toBe(draw())
    expect(draw()).toContain(CUTOUT.href)
  })
})
