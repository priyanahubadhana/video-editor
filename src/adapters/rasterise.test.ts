import { describe, expect, it } from 'vitest'
import { deltaE } from '../domain/colour.ts'
import { layoutThumbnail } from '../domain/thumb-layout.ts'
import { placeholderCutout } from '../testing/placeholder-cutout.ts'
import { decodePng, isPng } from '../testing/png-pixels.ts'
import { rasterise } from './rasterise.ts'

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
})
