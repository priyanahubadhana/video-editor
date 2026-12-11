import { describe, expect, it } from 'vitest'
import { deltaE } from '../domain/colour.ts'
import { layoutThumbnail } from '../domain/thumb-layout.ts'
import { placeholderCutout } from '../testing/placeholder-cutout.ts'
import { decodePng, isPng } from '../testing/png-pixels.ts'
import { rasterise, rasteriseOpaque } from './rasterise.ts'

/** The PNG's colour type from its IHDR: 2 full colour, 3 a palette, 6 full colour with alpha. */
const colourType = (png: Buffer): number => png.readUInt8(25)

describe('rasterise (resvg with the brand fonts)', () => {
  it('draws each variant as a 1280x720 PNG under 2 MB with the bottom-right 140x60 plain wash', () => {
    const cutout = placeholderCutout()
    for (const variant of [1, 2, 3] as const) {
      const { geometry, svg } = layoutThumbnail(['Claude edits', 'my videos'], cutout, variant)
      const png = rasterise(svg)
      expect(isPng(png)).toBe(true)
      expect(png.length).toBeLessThan(2 * 1024 * 1024)
      const pixels = decodePng(png)
      expect([pixels.width, pixels.height]).toEqual([1280, 720])
      // Plain: every pixel of the corner looks like the wash itself, so no cutout, ink or text is there. The wash's own grain and torn
      // edge reach about 13.3 from its flat colour (measured on the plain top-right corner); the grey cutout is 33 to 39 away.
      const { x, y, width, height } = geometry.clearCorner
      let worst = 0
      for (let row = y; row < y + height; row++) {
        for (let column = x; column < x + width; column++) worst = Math.max(worst, deltaE(pixels.at(column, row), geometry.wash))
      }
      expect(worst).toBeLessThan(18)
    }
  }, 60_000)
  it('letters the title in the brand font without the system fonts (ink inside the title box)', () => {
    const { geometry, svg } = layoutThumbnail(['Claude edits', 'my videos'], placeholderCutout(), 1)
    const pixels = decodePng(rasterise(svg))
    const [box] = geometry.boxes
    if (box === undefined) throw new Error('a title box expected')
    let ink = 0
    for (let row = box.y + 20; row < box.y + box.height - 20; row++) {
      for (let column = box.x + 20; column < box.x + box.width - 20; column++) if (deltaE(pixels.at(column, row), box.text) < 25) ink++
    }
    // Two lines of 128 px Caveat cover several percent of the box; with no font loaded resvg draws no text at all.
    expect(ink).toBeGreaterThan(0.03 * box.width * box.height)
  }, 60_000)

  it('draws a thumbnail opaque: a full-colour PNG with no alpha channel, the same picture as with one', () => {
    const { svg } = layoutThumbnail(['Claude edits', 'my videos'], placeholderCutout(), 1)

    const png = rasteriseOpaque(svg)

    expect(colourType(png)).toBe(2)
    const opaque = decodePng(png)
    const withAlpha = decodePng(rasterise(svg))
    for (const [x, y] of [[10, 10], [400, 300], [900, 500], [1270, 710]] as const) expect(opaque.at(x, y)).toBe(withAlpha.at(x, y))
  }, 60_000)

  it('over the byte limit (a frame of fine noise), shrinks to a 256-colour PNG under the limit that still looks the same', () => {
    // fine coloured noise over the whole frame: about 2.7 MB in full colour, the worst case for a PNG
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><filter id="n" x="0" y="0" width="1" height="1">' +
      '<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7"/><feComponentTransfer><feFuncA type="linear" slope="0" intercept="1"/></feComponentTransfer></filter>' +
      '<rect width="1280" height="720" filter="url(#n)"/></svg>'
    const full = rasteriseOpaque(svg)
    expect(full.length).toBeGreaterThan(2_000_000)

    const png = rasteriseOpaque(svg, 2_000_000)

    expect(png.length).toBeLessThan(2_000_000)
    expect(colourType(png)).toBe(3)
    const shrunk = decodePng(png)
    const original = decodePng(full)
    let total = 0
    for (let y = 5; y < 720; y += 50) for (let x = 5; x < 1280; x += 50) total += deltaE(shrunk.at(x, y), original.at(x, y))
    expect(total / (15 * 26)).toBeLessThan(6)
  }, 60_000)
})
