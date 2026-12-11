import type { Rgb } from '../domain/colour.ts'
import type { RgbFrame } from '../domain/caption-frames.ts'

export const CREAM: Rgb = { r: 247, g: 240, b: 225 }
export const INK: Rgb = { r: 27, g: 31, b: 46 }
export const GREY: Rgb = { r: 128, g: 128, b: 128 }

/** What to draw: a flat box centred at (`centreX`, `centreY`, shares of the frame) holding `words` words of block letters `capPx` tall. */
export interface CaptionDrawing {
  readonly width?: number
  readonly height?: number
  readonly background?: Rgb
  readonly box?: Rgb
  readonly text?: Rgb
  readonly centreX?: number
  readonly centreY?: number
  readonly capPx?: number
  readonly words?: number
  /** Letters in each word. */
  readonly letters?: number
  /** Two boxes stacked 0.1 em apart around centreY, each holding `words` words (a wrapped Shorts caption). */
  readonly stacked?: boolean
  /** How far apart stacked boxes are, in em (default 0.1); 0 makes them touch, so they read as one box holding two lines. */
  readonly stackGapEm?: number
  /**
   * The word being spoken (counted from 0): drawn with its own number of letters, in its own colour, with a bar 0.06 em thick 0.64 em below
   * the text's middle, in a box 1.65 em high (as our renderer draws it).
   */
  readonly spoken?: { readonly word: number; readonly letters: number; readonly colour: Rgb }
}

/**
 * A frame with one caption drawn on a flat background: block letters (0.5 em wide, 0.1 em apart, 0.3 em between words, the em being capPx / 0.7)
 * in a box reaching 0.3 em past the letters on every side. Fixed data, so a test sees exactly what it asked for.
 */
export function captionFrame({ width = 960, height = 540, background = GREY, box = CREAM, text = INK, centreX = 0.5, centreY = 0.83, capPx = 25, words = 3, letters = 3, stacked = false, stackGapEm = 0.1, spoken }: CaptionDrawing = {}): RgbFrame {
  const pixels = new Uint8Array(width * height * 3)
  const paint = (left: number, top: number, w: number, h: number, colour: Rgb): void => {
    for (let y = Math.max(0, top); y < Math.min(height, top + h); y++) {
      for (let x = Math.max(0, left); x < Math.min(width, left + w); x++) {
        const i = 3 * (y * width + x)
        pixels[i] = colour.r; pixels[i + 1] = colour.g; pixels[i + 2] = colour.b
      }
    }
  }
  paint(0, 0, width, height, background)
  if (words === 0) return { width, height, pixels }
  const em = capPx / 0.7
  const letter = Math.round(0.5 * em); const letterGap = Math.round(0.1 * em); const wordGap = Math.round(0.3 * em); const pad = Math.round(0.3 * em)
  const lettersIn = (w: number): number => (w === spoken?.word ? spoken.letters : letters)
  const wordWidth = (w: number): number => lettersIn(w) * letter + (lettersIn(w) - 1) * letterGap
  const wordLeft = (w: number): number => Array.from({ length: w }, (_, before) => wordWidth(before) + wordGap).reduce((sum, step) => sum + step, 0)
  const textWidth = wordLeft(words) - wordGap
  const padY = spoken === undefined ? pad : Math.round(0.825 * em - capPx / 2)
  const boxHeight = capPx + 2 * padY
  const middles = stacked ? [-0.5, 0.5].map((side) => centreY * height + side * (boxHeight + Math.round(stackGapEm * em))) : [centreY * height]
  for (const middle of middles) {
    const left = Math.round(centreX * width - textWidth / 2)
    const top = Math.round(middle - capPx / 2)
    paint(left - pad, top - padY, textWidth + 2 * pad, boxHeight, box)
    for (let w = 0; w < words; w++) {
      const colour = w === spoken?.word ? spoken.colour : text
      for (let l = 0; l < lettersIn(w); l++) paint(left + wordLeft(w) + l * (letter + letterGap), top, letter, capPx, colour)
    }
    if (spoken !== undefined) paint(left + wordLeft(spoken.word), Math.round(middle + 0.64 * em), wordWidth(spoken.word), Math.max(1, Math.round(0.06 * em)), spoken.colour)
  }
  return { width, height, pixels }
}
