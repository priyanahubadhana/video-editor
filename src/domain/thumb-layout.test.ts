import { describe, expect, it } from 'vitest'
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
})
