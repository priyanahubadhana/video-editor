import { LANDSCAPE_LIMITS, SHORTS_LIMITS, type LineLimits } from './caption-lines.ts'
import type { VideoSize } from './video-size.ts'
/** How captions look. Values copied from the brand kit (brand.json, "captions"); nothing is read from outside the repo at run time. */
export interface CaptionLayout {
  /** Text size, pixels (the font's em). */
  readonly sizePx: number
  /** Where the middle of the text sits, as a fraction of the video height from the top. */
  readonly centerY: number
  /** How many words and characters one caption line may hold. */
  readonly limits: LineLimits
  /** Whether a line that will not fit at 80% size may be split into two stacked pills (Shorts only; landscape shrinks instead). */
  readonly wraps: boolean
}

export const CAPTION_FONT = {
  /** Family name inside the font file; the file lives in assets/fonts/. */
  family: 'Atkinson Hyperlegible',
  bold: true,
} as const

/** The caption colours, as RGB hex (#RRGGBB). */
export interface CaptionColours {
  readonly pill: string
  readonly ink: string
  /** The word being spoken. */
  readonly active: string
  /** The bar under the word being spoken. */
  readonly underline: string
}

/** Colours as RGB hex. */
export const CAPTION_COLOURS: CaptionColours = {
  pill: '#F7F0E1',
  ink: '#1B1F2E',
  /** The word being spoken. */
  active: '#3A3566',
  /** The bar under the word being spoken. */
  underline: '#B9A6EA',
}

/** The 16:9 layout: 72 px, centred at 83% of the height. */
export const LANDSCAPE_LAYOUT: CaptionLayout = { sizePx: 72, centerY: 0.83, limits: LANDSCAPE_LIMITS, wraps: false }

/** The 9:16 Shorts layout on a 1920-high frame: 96 px, centred at 55% of the height, clear of the buttons. */
export const SHORTS_LAYOUT: CaptionLayout = { sizePx: 96, centerY: 0.55, limits: SHORTS_LIMITS, wraps: true }
/** How captions look in one style: the colours, and the layout for landscape and for portrait frames (sizes on a 1080-high landscape or 1920-high portrait frame). */
export interface CaptionLook {
  readonly colours: CaptionColours
  readonly landscape: CaptionLayout
  readonly shorts: CaptionLayout
}

/** The brand kit's look, shared by the built-in styles. */
export const DEFAULT_CAPTION_LOOK: CaptionLook = { colours: CAPTION_COLOURS, landscape: LANDSCAPE_LAYOUT, shorts: SHORTS_LAYOUT }

/** The Shorts layout's reference frame and the band the pills must stay in on it (x 110 to 830 of 1080). */
const SHORTS_FRAME = { width: 1080, height: 1920, left: 110, right: 830 } as const
const LANDSCAPE_FRAME_HEIGHT = 1080

/** A portrait frame counts as 9:16 Shorts when its width/height is within this share of 9/16. */
const SHORTS_ASPECT_TOLERANCE = 0.05

/** The sideways margin of every layout that is not the Shorts band, as a share of the width. */
const SIDE_MARGIN = 0.05

/**
 * Where captions go on a video of this size: the layout in pixels and the horizontal band the pills must stay inside.
 * Sizes scale with the height. The Shorts band (x 110 to 830 of 1080) is used only on a frame within 5% of 9:16 and scales with the width;
 * every other frame, portrait or not, gets a centred band with 5% margins.
 */
export function captionPlacementFor(size: VideoSize, look: CaptionLook = DEFAULT_CAPTION_LOOK): { readonly layout: CaptionLayout; readonly safeArea: { readonly left: number; readonly right: number } } {
  const centred = { left: Math.round(size.width * SIDE_MARGIN), right: Math.round(size.width * (1 - SIDE_MARGIN)) }
  if (size.height > size.width) {
    const scale = size.height / SHORTS_FRAME.height
    const layout = { ...look.shorts, sizePx: Math.round(look.shorts.sizePx * scale) }
    const isShorts = Math.abs(size.width / size.height / (SHORTS_FRAME.width / SHORTS_FRAME.height) - 1) <= SHORTS_ASPECT_TOLERANCE
    const wide = size.width / SHORTS_FRAME.width
    return { layout, safeArea: isShorts ? { left: Math.round(SHORTS_FRAME.left * wide), right: Math.round(SHORTS_FRAME.right * wide) } : centred }
  }
  const scale = size.height / LANDSCAPE_FRAME_HEIGHT
  return { layout: { ...look.landscape, sizePx: Math.round(look.landscape.sizePx * scale) }, safeArea: centred }
}

/** The font's line box (ascent 0.95 + descent 0.29) in em. ASS and libass size text by this box, so the ASS font size for an em of N px is N times this. */
export const LINE_BOX_EM = 1.24

/** The underline bar under the spoken word: its distance below the text's middle and its thickness, in em. */
export const UNDERLINE = { below: 0.64, thickness: 0.06 } as const

/** The pill's padding around the text, in em, and its corner radius, in em. */
export const PILL = { padX: 0.55, height: 1.65, radius: 0.5 } as const

/** Atkinson Hyperlegible Bold: advance width of printable ASCII (codes 32..126) in 1/1000 em, measured from the font file. */
const ADVANCE_ASCII = [320, 283, 410, 783, 619, 977, 702, 222, 366, 366, 434, 618, 243, 374, 243, 442, 652, 448, 586, 605, 626, 612, 632, 543, 625, 561, 243, 243, 573, 618, 573, 614, 754, 690, 639, 673, 686, 580, 544, 719, 679, 458, 560, 659, 537, 842, 700, 764, 626, 781, 654, 619, 617, 663, 656, 883, 699, 687, 621, 333, 442, 333, 589, 430, 314, 553, 596, 520, 596, 566, 367, 597, 572, 315, 259, 567, 314, 886, 572, 573, 596, 601, 372, 534, 379, 570, 526, 723, 533, 518, 516, 370, 234, 370, 533] as const
/** Width used for any character outside ASCII: wide, so a pill is never too narrow. */
const ADVANCE_OTHER = 800

/** The estimated width of `text` in pixels at `sizePx`: measured for ASCII, generous for the rest. */
export function textWidthPx(text: string, sizePx: number): number {
  let units = 0
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    units += code >= 32 && code <= 126 ? (ADVANCE_ASCII[code - 32] ?? ADVANCE_OTHER) : ADVANCE_OTHER
  }
  return (units * sizePx) / 1000
}
