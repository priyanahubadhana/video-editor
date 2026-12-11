// The check picture: the three thumbnails as they would sit on YouTube's white page, at home-page size and at phone size, so the owner sees whether they read.
// Pure: an SVG string (src/adapters/rasterise.ts draws it).
import { attribute } from './brand-art.ts'
import type { Cutout, Rect } from './thumb-layout.ts'

/** The check picture's drawing, its size, and where each thumbnail sits (in the thumbnails' order). */
export interface ThumbsCheck {
  readonly svg: string
  readonly width: number
  readonly height: number
  readonly home: readonly Rect[]
  readonly phone: readonly Rect[]
}

const WIDTH = 1340
const MARGIN = 40
const GAP = 30
/** YouTube's home grid on a laptop shows thumbnails about 400 px wide. */
const HOME = { width: 400, height: 225 }
/** A phone's search list shows them about 168 px wide. */
const PHONE = { width: 168, height: 94.5 }
const GREY = '#E5E5E5'
const LABEL = '#606060'

/** A label in the brand's reading font. */
const label = (x: number, y: number, text: string): string =>
  `<text x="${x}" y="${y}" font-family="Atkinson Hyperlegible" font-weight="700" font-size="20" fill="${LABEL}">${text}</text>`

/** One thumbnail with rounded corners (as YouTube shows them) and grey bars where the video title would be. */
function placed(thumb: Cutout, place: Rect, id: string, titleBars: number): string {
  const { x, y, width, height } = place
  const radius = Math.round(width / 33)
  const clip = `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}"/></clipPath>`
  const bars = Array.from({ length: titleBars }, (_, i) => `<rect x="${x}" y="${(y + height + 12 + i * 22).toFixed(1)}" width="${Math.round(width * (i === 0 ? 0.9 : 0.6))}" height="12" rx="6" fill="${GREY}"/>`).join('')
  return `<defs>${clip}</defs><image x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="none" clip-path="url(#${id})" href="${attribute(thumb.href)}"/>${bars}`
}

/** The thumbnails, in order, on a white page: a row at home-page size, and below it a row at phone size. */
export function thumbsCheck(thumbs: readonly Cutout[]): ThumbsCheck {
  const homeTop = MARGIN + 30
  const home = thumbs.map((_, i): Rect => ({ x: MARGIN + i * (HOME.width + GAP), y: homeTop, ...HOME }))
  const phoneTop = homeTop + HOME.height + 80 + 30
  const phone = thumbs.map((_, i): Rect => ({ x: MARGIN, y: phoneTop + i * (PHONE.height + 16), ...PHONE }))
  const body = label(MARGIN, homeTop - 14, 'Home page (400 px wide)') +
    thumbs.map((thumb, i) => placed(thumb, home[i] as Rect, `home-${i + 1}`, 2)).join('') +
    label(MARGIN, phoneTop - 14, 'Phone (168 px wide)') +
    thumbs.map((thumb, i) => {
      const place = phone[i] as Rect
      // on a phone the title sits beside the thumbnail
      const beside = [0, 1].map((line) => `<rect x="${place.x + place.width + 14}" y="${place.y + 6 + line * 22}" width="${line === 0 ? 260 : 170}" height="12" rx="6" fill="${GREY}"/>`).join('')
      return placed(thumb, place, `phone-${i + 1}`, 0) + beside
    }).join('')
  const height = Math.ceil(phoneTop + thumbs.length * (PHONE.height + 16) + MARGIN)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" height="${height}">` +
    `<rect width="${WIDTH}" height="${height}" fill="#FFFFFF"/>${body}</svg>`
  return { svg, width: WIDTH, height, home, phone }
}
