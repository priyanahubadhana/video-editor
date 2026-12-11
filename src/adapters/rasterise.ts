// The one place SVG becomes PNG: resvg, with only the brand fonts (assets/brand), never the system's.
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'
import { encodeRgbPng } from './png-encode.ts'

/** The brand fonts the thumbnails use (OFL, see assets/brand/README.md). */
const FONT_FILES: readonly string[] = ['Caveat-Bold.ttf', 'AtkinsonHyperlegible-Bold.ttf']
  .map((name) => fileURLToPath(new URL(`../../assets/brand/${name}`, import.meta.url)))

/** The SVG drawn to PNG bytes at its own size. */
export function rasterise(svg: string): Buffer {
  const renderer = new Resvg(svg, { font: { loadSystemFonts: false, fontFiles: [...FONT_FILES], defaultFontFamily: 'Caveat' } })
  return renderer.render().asPng()
}

/** The SVG drawn as an opaque PNG (no alpha channel; anything see-through lies on white), for a picture that is uploaded or shown as it is. */
export function rasteriseOpaque(svg: string, _maxBytes = Infinity): Buffer {
  const rendered = new Resvg(svg, { font: { loadSystemFonts: false, fontFiles: [...FONT_FILES], defaultFontFamily: 'Caveat' } }).render()
  const rgba = rendered.pixels
  const rgb = new Uint8Array(rendered.width * rendered.height * 3)
  for (let p = 0, q = 0; p < rgba.length; p += 4, q += 3) {
    // resvg's pixels are premultiplied: over white, each channel gains what the alpha leaves
    const clear = 255 - (rgba[p + 3] ?? 255)
    rgb[q] = (rgba[p] ?? 0) + clear
    rgb[q + 1] = (rgba[p + 1] ?? 0) + clear
    rgb[q + 2] = (rgba[p + 2] ?? 0) + clear
  }
  return encodeRgbPng({ width: rendered.width, height: rendered.height, rgb })
}
