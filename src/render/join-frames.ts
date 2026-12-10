/**
 * The frame number a point in the output falls on, rounded from seconds. The one place the rounding lives:
 * the cut renderer sizes its parts with it and the zoom filter switches on it, so a join is the same frame in both.
 */
export const frameAt = (seconds: number, fps: number): number => Math.round(seconds * fps)

/**
 * How many frames the cut renderer makes from parts of these lengths (seconds): each part's frames come from the running total,
 * so rounding never adds up to drift, and the whole is the rounded total.
 */
export function framesOfParts(lengths: readonly number[], fps: number): number {
  let planned = 0
  for (const length of lengths) planned += length
  return frameAt(planned, fps)
}
