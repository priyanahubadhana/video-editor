// The thumbnail's layout in the brand look: title parts, the cutout and a variant -> an SVG picture 1280x720 and where everything sits.
// Pure: no files, no fonts loaded (text is measured with Caveat Bold's advance widths).
import { attribute, BRAND, letters, paintedBox, picture, wash as washShape } from './brand-art.ts'
import { CAVEAT_BOLD } from './caveat-widths.ts'
import type { HexColour } from './colour.ts'
import { UserError } from './user-error.ts'

/** Which of the three thumbnails: 1 lavender wash, 2 pink wash, 3 the two-box template. */
export type ThumbVariant = 1 | 2 | 3

/** The cut-out person: an image the SVG can load (a data: URI) and its size in pixels. */
export interface Cutout {
  readonly href: string
  readonly width: number
  readonly height: number
}

/** A rectangle in pixels of the 1280x720 canvas. */
export interface Rect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** One painted title box and the lines of text in it. */
export interface TitleBox extends Rect {
  readonly fill: HexColour
  readonly text: HexColour
  readonly fontSize: number
  /** Each line with its measured width at `fontSize`, centred in the box. */
  readonly lines: readonly { readonly text: string; readonly width: number }[]
}

/** Where everything sits, for checking without pixels. */
export interface ThumbGeometry {
  readonly width: number
  readonly height: number
  /** The left part where the title boxes must stay. */
  readonly titleArea: Rect
  readonly boxes: readonly TitleBox[]
  /** The colour of the wash behind the cutout. */
  readonly wash: HexColour
  /** Where the cutout image is placed (it may run under the clear corner, which is cut out of it). */
  readonly cutout: Rect
  /** The bottom-right corner kept free of drawing for YouTube's time stamp. */
  readonly clearCorner: Rect
}

export interface ThumbLayout {
  readonly svg: string
  readonly geometry: ThumbGeometry
}

const WIDTH = 1280
const HEIGHT = 720
/** The largest title size (brand kit: Caveat Bold 116 to 128 px). */
const MAX_SIZE = 128
/** The smallest title size; a title that does not fit at it is refused. */
const MIN_SIZE = 116
/** The left part for the one-box variants: the template's box (x 50 to 700), allowed a little into the wash for 14-character lines. */
const ONE_BOX_AREA: Rect = { x: 30, y: 40, width: 730, height: 640 }
/** Room left and right of the text inside a box at its natural width (the template: 65 px). */
const SIDE_ROOM = 65
/** The least room left and right of the text when a line is as wide as the box allows. */
const MIN_SIDE_ROOM = 30
const MIN_BOX_WIDTH = 460

/** How wide `text` is in Caveat Bold at `size` px (characters the table lacks count as half an em). */
function textWidth(text: string, size: number): number {
  let em = 0
  for (const ch of text) em += CAVEAT_BOLD[ch] ?? 0.5
  return em * size
}

/** The largest size from 128 down to 116 px at which every line fits `maxBoxWidth`, or undefined. */
function fitSize(lines: readonly string[], maxBoxWidth: number): number | undefined {
  const widestEm = Math.max(...lines.map((line) => textWidth(line, 1)))
  const size = Math.min(MAX_SIZE, Math.floor((maxBoxWidth - 2 * MIN_SIDE_ROOM) / widestEm))
  return size >= MIN_SIZE ? size : undefined
}

/** Where the cutout may go in the one-box variants: right of the title, standing on the bottom edge (template 1: x 760 to 1280). */
const ONE_BOX_CUTOUT_AREA: Rect = { x: 720, y: 80, width: 560, height: 640 }

/** The cutout as large as fits `area`, standing on its bottom edge, centred across it. */
function placeCutout(cutout: Cutout, area: Rect): Rect {
  const scale = Math.min(area.width / cutout.width, area.height / cutout.height)
  const width = cutout.width * scale
  const height = cutout.height * scale
  return { x: area.x + (area.width - width) / 2, y: area.y + area.height - height, width, height }
}

/** The wash behind the cutout (kit.js BACK): a torn-edged band from x 700 to past the right edge. */
const WASH_SHAPE = 'M720 -40 C900 -60 1300 -40 1330 -20 C1340 300 1340 600 1330 760 C1100 780 820 770 700 760 C640 500 660 200 720 -40Z'

/** The fixed seeds of each variant's strokes, so the same input always draws the same picture. */
const SEEDS = { 1: { box: 71, text: 3 }, 2: { box: 72, text: 5 }, 3: { box: 81, text: 6 } } as const

/** The title lines drawn centred in their box, baselines spaced as in the templates. */
function drawBox(box: TitleBox, edge: HexColour, seed: { readonly box: number; readonly text: number }): string {
  const firstBaseline = box.y + box.fontSize * 1.09
  return paintedBox(box.x, box.y, box.width, box.height, box.fill, edge, seed.box) +
    box.lines.map((line, index) => letters(box.x + box.width / 2, firstBaseline + index * box.fontSize * 1.02, line.text, box.fontSize, box.text, seed.text + index)).join('')
}

const tooWide = (): UserError => new UserError(`The title does not fit its box on the thumbnail, even at the smallest letters (${MIN_SIZE} px). Use shorter words and run it again.`, 1)

/** A box holding `lines` at `size`, `x` its left edge, its middle at `middleY`. */
function boxFor(lines: readonly string[], size: number, x: number, middleY: number, maxWidth: number, fill: HexColour, text: HexColour): TitleBox {
  const measured = lines.map((line) => ({ text: line, width: textWidth(line, size) }))
  const widest = Math.max(...measured.map((line) => line.width))
  const width = Math.round(Math.min(maxWidth, Math.max(MIN_BOX_WIDTH, widest + 2 * SIDE_ROOM)))
  const height = Math.round(size * (1.59 + 1.02 * (lines.length - 1)))
  return { x, y: Math.round(middleY - height / 2), width, height, fill, text, fontSize: size, lines: measured }
}

/** The thumbnail for `parts` (one or two lines from splitTitle), the cutout and the variant. Throws a UserError when the title cannot fit. */
export function layoutThumbnail(parts: readonly string[], cutout: Cutout, variant: ThumbVariant): ThumbLayout {
  const area = ONE_BOX_AREA
  const left = 40
  const maxWidth = area.x + area.width - left
  const size = fitSize(parts, maxWidth)
  if (size === undefined) throw tooWide()
  const box = boxFor(parts, size, left, 315, maxWidth, BRAND.yellow, BRAND.ink)
  const [wash, washEdge] = variant === 2 ? [BRAND.pink, BRAND.pinkEdge] : [BRAND.lavender, BRAND.lavenderEdge]
  const placed = placeCutout(cutout, ONE_BOX_CUTOUT_AREA)
  const none: Rect = { x: 0, y: 0, width: 0, height: 0 }
  const body = washShape(WASH_SHAPE, wash, washEdge, 0, 0, 0.95) +
    `<image x="${placed.x.toFixed(1)}" y="${placed.y.toFixed(1)}" width="${placed.width.toFixed(1)}" height="${placed.height.toFixed(1)}" preserveAspectRatio="none" href="${attribute(cutout.href)}"/>` +
    drawBox(box, BRAND.yellowEdge, SEEDS[variant])
  return { svg: picture(WIDTH, HEIGHT, body), geometry: { width: WIDTH, height: HEIGHT, titleArea: area, boxes: [box], wash, cutout: placed, clearCorner: none } }
}
