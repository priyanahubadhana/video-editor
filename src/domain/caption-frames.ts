/** A video frame as red, green, blue bytes, row by row (3 bytes a pixel). */
export interface RgbFrame { readonly width: number; readonly height: number; readonly pixels: Uint8Array }

/** A colour, 0 to 255 a channel. */
export interface Rgb { readonly r: number; readonly g: number; readonly b: number }

/** A caption seen in one frame: its box (one pill, or two stacked) and what is written in it. Pixels of that frame. */
export interface FrameCaption {
  readonly top: number
  readonly bottom: number
  readonly left: number
  readonly right: number
  readonly box: Rgb
  readonly text: Rgb
  /** From the top of the tallest letters to the line they sit on. */
  readonly capPx: number
  readonly words: number
}

/** The caption in one frame, or undefined when there is none. Pure. */
export function readCaption(_frame: RgbFrame): FrameCaption | undefined {
  return undefined
}
