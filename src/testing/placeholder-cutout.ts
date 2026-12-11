import { Resvg } from '@resvg/resvg-js'
import type { Cutout } from '../domain/thumb-layout.ts'

/** A stand-in for a cut-out person until the cutout step exists: a grey head and shoulders on a transparent background, 900x1000, as a PNG data: URI. */
export function placeholderCutout(): Cutout {
  const width = 900
  const height = 1000
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
    `<ellipse cx="450" cy="330" rx="200" ry="250" fill="#8C8279"/>` +
    `<path d="M40 1000 C60 640 840 640 860 1000Z" fill="#8C8279"/>` +
    `<ellipse cx="450" cy="330" rx="206" ry="256" fill="none" stroke="#F7F0E1" stroke-width="8"/></svg>`
  const png = new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng()
  return { href: `data:image/png;base64,${png.toString('base64')}`, width, height }
}
