// The one place SVG becomes PNG: resvg, with only the brand fonts (assets/brand), never the system's.
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'
import { encodePalettePng, encodeRgbPng } from './png-encode.ts'

/** The brand fonts the thumbnails use (OFL, see assets/brand/README.md). */
const FONT_FILES: readonly string[] = ['Caveat-Bold.ttf', 'AtkinsonHyperlegible-Bold.ttf']
  .map((name) => fileURLToPath(new URL(`../../assets/brand/${name}`, import.meta.url)))

/** The SVG drawn to PNG bytes at its own size. */
export function rasterise(svg: string): Buffer {
  const renderer = new Resvg(svg, { font: { loadSystemFonts: false, fontFiles: [...FONT_FILES], defaultFontFamily: 'Caveat' } })
  return renderer.render().asPng()
}

/** The SVG drawn as an opaque PNG (no alpha channel; anything see-through lies on white), for a picture that is uploaded or shown as it is: full colour, or 256 colours when full colour is `maxBytes` or more. */
export function rasteriseOpaque(svg: string, maxBytes = Infinity): Buffer {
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
  const image = { width: rendered.width, height: rendered.height, rgb }
  const full = encodeRgbPng(image)
  if (full.length < maxBytes) return full
  // 256 colours is one byte a pixel: 1280x720 is at most about 0.93 MB however busy, so this always fits YouTube's 2,000,000 bytes
  const palette = encodePalettePng(image)
  if (palette.length >= maxBytes) throw new Error(`A ${image.width}x${image.height} picture came out at ${palette.length} bytes even with 256 colours, over the limit of ${maxBytes}.`)
  return palette
}
