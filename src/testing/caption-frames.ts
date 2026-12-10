import type { Rgb, RgbFrame } from '../domain/caption-frames.ts'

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
}

/**
 * A frame with one caption drawn on a flat background: block letters (0.5 em wide, 0.1 em apart, 0.3 em between words, the em being capPx / 0.7)
 * in a box reaching 0.3 em past the letters on every side. Fixed data, so a test sees exactly what it asked for.
 */
export function captionFrame({ width = 960, height = 540, background = GREY, box = CREAM, text = INK, centreX = 0.5, centreY = 0.83, capPx = 25, words = 3, letters = 3, stacked = false }: CaptionDrawing = {}): RgbFrame {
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
  const wordWidth = letters * letter + (letters - 1) * letterGap
  const textWidth = words * wordWidth + (words - 1) * wordGap
  const boxHeight = capPx + 2 * pad
  const middles = stacked ? [-0.5, 0.5].map((side) => centreY * height + side * (boxHeight + Math.round(0.1 * em))) : [centreY * height]
  for (const middle of middles) {
    const left = Math.round(centreX * width - textWidth / 2)
    const top = Math.round(middle - capPx / 2)
    paint(left - pad, top - pad, textWidth + 2 * pad, boxHeight, box)
    for (let w = 0; w < words; w++) {
      for (let l = 0; l < letters; l++) paint(left + w * (wordWidth + wordGap) + l * (letter + letterGap), top, letter, capPx, text)
    }
  }
  return { width, height, pixels }
}
