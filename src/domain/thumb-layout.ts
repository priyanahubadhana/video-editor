// The thumbnail's layout in the brand look: title parts, the cutout and a variant -> an SVG picture 1280x720 and where everything sits.
// Pure: no files, no fonts loaded (text is measured with Caveat Bold's advance widths).
import { arrow, attribute, BRAND, letters, paintedBox, picture, wash as washShape } from './brand-art.ts'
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
  /** Where the cutout image is placed: standing on the bottom edge, ending left of the clear corner. */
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
/** YouTube's time stamp covers the bottom-right 140x60 (brand kit): nothing is drawn there but the wash. */
const CLEAR_CORNER: Rect = { x: WIDTH - 140, y: HEIGHT - 60, width: 140, height: 60 }
/** The cutout's right edge: left of the clear corner by YouTube's 12 px stamp margin, so the person is never cut there (a straight notch out of a shoulder looked wrong). */
const CUTOUT_RIGHT = CLEAR_CORNER.x - 12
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

/** The cutout's room in the one-box variants: from 30 px right of the title box (never left of x 680) to CUTOUT_RIGHT, from y 80 to the bottom. */
function oneBoxCutoutArea(box: TitleBox | undefined): Rect {
  const x = Math.max(680, box === undefined ? 0 : box.x + box.width + 30)
  return { x, y: 80, width: CUTOUT_RIGHT - x, height: HEIGHT - 80 }
}

/** The cutout as large as fits `area`, standing on its bottom edge, centred across it. */
function placeCutout(cutout: Cutout, area: Rect): Rect {
  const scale = Math.min(area.width / cutout.width, area.height / cutout.height)
  const width = cutout.width * scale
  const height = cutout.height * scale
  return { x: area.x + (area.width - width) / 2, y: area.y + area.height - height, width, height }
}

/** The wash behind the cutout (kit.js BACK): a torn-edged band from x 700 to past the right edge. */
const WASH_SHAPE = 'M720 -40 C900 -60 1300 -40 1330 -20 C1340 300 1340 600 1330 760 C1100 780 820 770 700 760 C640 500 660 200 720 -40Z'

/** A box as drawn: its place and text, its edge colour and the fixed seeds of its strokes (the same input always draws the same picture). */
interface PaintedBox {
  readonly box: TitleBox
  readonly edge: HexColour
  readonly seeds: { readonly box: number; readonly text: number }
}

/** The title lines drawn centred in their box, baselines spaced as in the templates. */
function drawBox({ box, edge, seeds }: PaintedBox): string {
  const firstBaseline = box.y + box.fontSize * 1.09
  return paintedBox(box.x, box.y, box.width, box.height, box.fill, edge, seeds.box) +
    box.lines.map((line, index) => letters(box.x + box.width / 2, firstBaseline + index * box.fontSize * 1.02, line.text, box.fontSize, box.text, seeds.text + index)).join('')
}

const tooWide = (): UserError => new UserError(`The title does not fit its box on the thumbnail, even at the smallest letters (${MIN_SIZE} px). Use shorter words and run it again.`, 1)

/** The largest size that fits every line in `maxBoxWidth`; refuses the title when none does. */
function sizeFor(lines: readonly string[], maxBoxWidth: number): number {
  const size = fitSize(lines, maxBoxWidth)
  if (size === undefined) throw tooWide()
  return size
}

/** A box holding `lines` at `size`, its middle at `middleY`; its left edge at `left`, or its right edge at `right`. */
function boxFor(lines: readonly string[], size: number, edge: { readonly left: number } | { readonly right: number }, middleY: number, maxWidth: number, fill: HexColour, text: HexColour): TitleBox {
  const measured = lines.map((line) => ({ text: line, width: textWidth(line, size) }))
  const widest = Math.max(...measured.map((line) => line.width))
  const width = Math.round(Math.min(maxWidth, Math.max(MIN_BOX_WIDTH, widest + 2 * SIDE_ROOM)))
  const height = Math.round(size * (1.59 + 1.02 * (lines.length - 1)))
  const x = 'left' in edge ? edge.left : edge.right - width
  return { x, y: Math.round(middleY - height / 2), width, height, fill, text, fontSize: size, lines: measured }
}

/** Variants 1 and 2 (template 1): every line in one yellow box on the left. */
function oneBox(parts: readonly string[], seeds: PaintedBox['seeds']): readonly PaintedBox[] {
  const left = 40
  const maxWidth = ONE_BOX_AREA.x + ONE_BOX_AREA.width - left
  return [{ box: boxFor(parts, sizeFor(parts, maxWidth), { left }, 315, maxWidth, BRAND.yellow, BRAND.ink), edge: BRAND.yellowEdge, seeds }]
}

/** The most room the two-box variant's title may take (template 2 has boxes to x 890; kept to 800 so the person has room left of the clear corner). */
const TWO_BOX_AREA: Rect = { x: 40, y: 60, width: 760, height: 600 }
/** The widest a box of the two-box variant may be. */
const TWO_BOX_MAX_WIDTH = 720
/** How far the second box's right end reaches past the first box's (template 2: the second sits lower and further right). */
const SECOND_BOX_STEP = 80

/** Variant 3 (template 2): the first part in a blue box top-left, the second in a green box lower right, both the same size; the second only as far right as it needs, so a short title leaves the person more room. */
function twoBoxes(parts: readonly string[]): readonly PaintedBox[] {
  const size = sizeFor(parts, TWO_BOX_MAX_WIDTH)
  const [first = '', second] = parts
  const firstBox = boxFor([first], size, { left: 60 }, 210, TWO_BOX_MAX_WIDTH, BRAND.blue, BRAND.violet)
  const boxes: PaintedBox[] = [{ box: firstBox, edge: BRAND.blueEdge, seeds: { box: 81, text: 6 } }]
  if (second !== undefined) {
    const width = boxFor([second], size, { left: 0 }, 510, TWO_BOX_MAX_WIDTH, BRAND.green, BRAND.ink).width
    const right = Math.min(TWO_BOX_AREA.x + TWO_BOX_AREA.width - 10, Math.max(firstBox.x + firstBox.width + SECOND_BOX_STEP, TWO_BOX_AREA.x + 20 + width))
    boxes.push({ box: boxFor([second], size, { right }, 510, TWO_BOX_MAX_WIDTH, BRAND.green, BRAND.ink), edge: BRAND.greenEdge, seeds: { box: 83, text: 7 } })
  }
  return boxes
}

/** The two-box variant's title area, ending 10 px past its boxes, and the cutout's room from there to CUTOUT_RIGHT. */
function twoBoxAreas(boxes: readonly TitleBox[]): readonly [Rect, Rect] {
  const right = Math.max(...boxes.map((box) => box.x + box.width)) + 10
  return [{ ...TWO_BOX_AREA, width: right - TWO_BOX_AREA.x }, { x: right, y: 120, width: CUTOUT_RIGHT - right, height: HEIGHT - 120 }]
}

/** The brush arrow from the first box's right end down to the top of the second (template 2). */
function arrowBetween(first: TitleBox, second: TitleBox): string {
  const fromX = first.x + first.width + 20
  const toX = Math.min(fromX + 100, second.x + second.width - 60)
  return arrow([fromX, first.y + first.height / 2], [toX, second.y - 8], 82)
}

/** The thumbnail for `parts` (one or two lines from splitTitle), the cutout and the variant. Throws a UserError when the title cannot fit. */
export function layoutThumbnail(parts: readonly string[], cutout: Cutout, variant: ThumbVariant): ThumbLayout {
  const painted = variant === 3 ? twoBoxes(parts) : oneBox(parts, variant === 1 ? { box: 71, text: 3 } : { box: 72, text: 5 })
  const boxes = painted.map(({ box }) => box)
  const [titleArea, cutoutArea] = variant === 3 ? twoBoxAreas(boxes) : [ONE_BOX_AREA, oneBoxCutoutArea(boxes[0])]
  const [wash, washEdge] = variant === 1 ? [BRAND.lavender, BRAND.lavenderEdge] : [BRAND.pink, BRAND.pinkEdge]
  const placed = placeCutout(cutout, cutoutArea)
  const [first, second] = boxes
  const body = washShape(WASH_SHAPE, wash, washEdge, 0, 0, 0.95) +
    `<image x="${placed.x.toFixed(1)}" y="${placed.y.toFixed(1)}" width="${placed.width.toFixed(1)}" height="${placed.height.toFixed(1)}" preserveAspectRatio="none" href="${attribute(cutout.href)}"/>` +
    painted.map(drawBox).join('') +
    (first !== undefined && second !== undefined ? arrowBetween(first, second) : '')
  return { svg: picture(WIDTH, HEIGHT, body), geometry: { width: WIDTH, height: HEIGHT, titleArea, boxes, wash, cutout: placed, clearCorner: CLEAR_CORNER } }
}
