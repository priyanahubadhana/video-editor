// The thumbnail's stand-in for a cut-out person when no face was found: the photo in a painted cream frame, drawn with the brand art code.
// Pure: an SVG string; src/adapters/cutout.ts draws it to a PNG.
import { attribute, BRAND, paintedBox, sticker } from './brand-art.ts'
import type { Cutout } from './thumb-layout.ts'

/** The framed photo's drawing and its size in pixels. */
export interface FramedPhoto {
  readonly svg: string
  readonly width: number
  readonly height: number
}

/** The photo is drawn this tall, whatever its own size (thumb-layout scales the whole sticker to fit). */
const PHOTO_HEIGHT = 880
/** The cream frame's width around the photo. */
const FRAME = 34
/** Room around the frame for the watercolour's spill and the brush line, kept see-through. */
const MARGIN = 26
/** The photo's rounded corners. */
const CORNER = 12

/** `photo` (an image the SVG can load and its size) in a painted cream frame with an ink brush edge, on a see-through background. */
export function framedPhoto(photo: Cutout): FramedPhoto {
  const photoWidth = Math.round(PHOTO_HEIGHT * photo.width / photo.height)
  const width = photoWidth + 2 * (FRAME + MARGIN)
  const height = PHOTO_HEIGHT + 2 * (FRAME + MARGIN)
  const left = MARGIN + FRAME
  const clip = `<clipPath id="photo"><rect x="${left}" y="${left}" width="${photoWidth}" height="${PHOTO_HEIGHT}" rx="${CORNER}"/></clipPath>`
  // solid paper under the watercolour, so the frame is not see-through where the wash is thin
  const under = `<rect x="${MARGIN + 6}" y="${MARGIN + 6}" width="${photoWidth + 2 * FRAME - 6}" height="${PHOTO_HEIGHT + 2 * FRAME - 6}" rx="20" fill="${BRAND.paper}"/>`
  const body = under + paintedBox(MARGIN, MARGIN, photoWidth + 2 * FRAME, PHOTO_HEIGHT + 2 * FRAME, BRAND.paper, BRAND.yellowEdge, 91) +
    `<image x="${left}" y="${left}" width="${photoWidth}" height="${PHOTO_HEIGHT}" preserveAspectRatio="xMidYMid slice" clip-path="url(#photo)" href="${attribute(photo.href)}"/>`
  return { svg: sticker(width, height, body, clip), width, height }
}
