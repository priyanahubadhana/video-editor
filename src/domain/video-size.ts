/** A picture's size in pixels. */
export interface VideoSize { readonly width: number; readonly height: number }

const down = (n: number): number => n - (n % 2)

/** The nearest size x264 (yuv420p) can write: an odd width or height loses its last pixel column or row (a crop, so nothing gets soft). */
export function evenSize({ width, height }: VideoSize): VideoSize {
  return { width: down(width), height: down(height) }
}

/** What every step's summary says when it had to trim (said once, in the same words everywhere). */
export const TRIMMED_NOTE = 'trimmed 1 px to an even size'

/** The note for a picture of this size: empty when it needed no trim. */
export function trimNote(size: VideoSize): string {
  const even = evenSize(size)
  return even.width === size.width && even.height === size.height ? '' : TRIMMED_NOTE
}

/** `{ trimmed: true }` for a picture that needed a trim, nothing for one that did not (to spread into a step's result). */
export function trimmedIf(size: VideoSize): { readonly trimmed?: true } {
  return trimNote(size) === '' ? {} : { trimmed: true }
}
