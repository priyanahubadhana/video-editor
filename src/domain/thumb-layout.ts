// The thumbnail's layout in the brand look: title parts, the cutout and a variant -> an SVG picture 1280x720 and where everything sits.
// Pure: no files, no fonts loaded (text is measured with Caveat Bold's advance widths).
import type { HexColour } from './colour.ts'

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

/** The thumbnail for `parts` (one or two lines from splitTitle), the cutout and the variant. Throws a UserError when the title cannot fit. */
export function layoutThumbnail(parts: readonly string[], cutout: Cutout, variant: ThumbVariant): ThumbLayout {
  void parts
  void cutout
  void variant
  const none: Rect = { x: 0, y: 0, width: 0, height: 0 }
  return { svg: '', geometry: { width: 0, height: 0, titleArea: none, boxes: [], wash: '#000000', cutout: none, clearCorner: none } }
}
