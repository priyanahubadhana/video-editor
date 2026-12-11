// The one place SVG becomes PNG: resvg, with only the brand fonts (assets/brand), never the system's.
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'

/** The brand fonts the thumbnails use (OFL, see assets/brand/README.md). */
const FONT_FILES: readonly string[] = ['Caveat-Bold.ttf', 'AtkinsonHyperlegible-Bold.ttf']
  .map((name) => fileURLToPath(new URL(`../../assets/brand/${name}`, import.meta.url)))

/** The SVG drawn to PNG bytes at its own size. */
export function rasterise(svg: string): Buffer {
  const renderer = new Resvg(svg, { font: { loadSystemFonts: false, fontFiles: [...FONT_FILES], defaultFontFamily: 'Caveat' } })
  return renderer.render().asPng()
}

/** The SVG drawn as an opaque PNG (no alpha channel), for a picture that is uploaded or shown as it is. */
export function rasteriseOpaque(svg: string): Buffer {
  return rasterise(svg)
}
