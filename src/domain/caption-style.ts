/** How captions look. Values copied from the brand kit (brand.json, "captions"); nothing is read from outside the repo at run time. */
export interface CaptionLayout {
  /** Text size, pixels (the font's em). */
  readonly sizePx: number
  /** Where the middle of the text sits, as a fraction of the video height from the top. */
  readonly centerY: number
}

export const CAPTION_FONT = {
  /** Family name inside the font file; the file lives in assets/fonts/. */
  family: 'Atkinson Hyperlegible',
  bold: true,
} as const

/** Colours as RGB hex. */
export const CAPTION_COLOURS = {
  pill: '#F7F0E1',
  ink: '#1B1F2E',
  /** The word being spoken. */
  active: '#3A3566',
  /** The bar under the word being spoken. */
  underline: '#D9CCF4',
} as const

/** The 16:9 layout: 72 px, centred at 83% of the height. */
export const LANDSCAPE_LAYOUT: CaptionLayout = { sizePx: 72, centerY: 0.83 }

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
