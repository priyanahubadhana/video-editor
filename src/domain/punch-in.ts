/** One picture in shades of grey, row by row, one byte a pixel. */
export interface GreyFrame { readonly width: number; readonly height: number; readonly pixels: Uint8Array }

/** The strongest punch-in looked for (past the editor's own limit, so a channel that zooms harder is still seen). */
const MAX_STRENGTH = 1.5
/** A smaller change than this (1%) is not a punch-in. */
const MIN_STRENGTH = 1.01
/** A punch-in explains the change: zooming leaves at most this share of the difference the cut made (captions burnt in on top, never zoomed, leave about half). */
const EXPLAINED = 0.7

/** One guess: the zoom, and where it centres (shares of the picture). */
interface Guess { readonly strength: number; readonly x: number; readonly y: number }

/** Brightness of `frame` at pixel position (x, y), blended between the four pixels around it; positions past the edge take the edge. */
function sample({ width, height, pixels }: GreyFrame, x: number, y: number): number {
  const cx = Math.min(width - 1, Math.max(0, x))
  const cy = Math.min(height - 1, Math.max(0, y))
  const x0 = Math.floor(cx)
  const y0 = Math.floor(cy)
  const x1 = Math.min(width - 1, x0 + 1)
  const y1 = Math.min(height - 1, y0 + 1)
  const fx = cx - x0
  const fy = cy - y0
  const at = (px: number, py: number): number => pixels[py * width + px] ?? 0
  return (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy
}

/** How far `close` is from `wide` seen through the guess: the mean brightness difference over every `step`-th pixel. */
function mismatch(wide: GreyFrame, close: GreyFrame, { strength, x, y }: Guess, step: number): number {
  const { width, height } = close
  let sum = 0
  let count = 0
  for (let py = 0; py < height; py += step) {
    for (let px = 0; px < width; px += step) {
      const u = x + ((px + 0.5) / width - x) / strength
      const v = y + ((py + 0.5) / height - y) / strength
      sum += Math.abs(sample(wide, u * wide.width - 0.5, v * wide.height - 0.5) - (close.pixels[py * width + px] ?? 0))
      count++
    }
  }
  return sum / count
}

/** The frame `factor` times smaller each way, each pixel the average of the block it covers (so the coarse look sees every pixel, not every few). */
function shrink({ width, height, pixels }: GreyFrame, factor: number): GreyFrame {
  const small = { width: Math.max(1, Math.floor(width / factor)), height: Math.max(1, Math.floor(height / factor)) }
  const out = new Uint8Array(small.width * small.height)
  for (let y = 0; y < small.height; y++) {
    for (let x = 0; x < small.width; x++) {
      let sum = 0
      for (let dy = 0; dy < factor; dy++) for (let dx = 0; dx < factor; dx++) sum += pixels[(y * factor + dy) * width + x * factor + dx] ?? 0
      out[y * small.width + x] = Math.round(sum / (factor * factor))
    }
  }
  return { ...small, pixels: out }
}

/** Every value from `from` to `to` (both kept within `min`..`max`) in steps of `step`. */
function range(from: number, to: number, step: number, min: number, max: number): number[] {
  const values: number[] = []
  for (let value = Math.max(min, from); value <= Math.min(max, to) + 1e-9; value += step) values.push(value)
  return values
}

/** The best guess on a grid around `centre`: strengths `span` either side in `sStep`s, focus `fSpan` either side in `fStep`s. */
function search(wide: GreyFrame, close: GreyFrame, centre: Guess, span: number, sStep: number, fSpan: number, fStep: number, pixelStep: number): { readonly guess: Guess; readonly error: number } {
  let best = { guess: centre, error: Infinity }
  for (const strength of range(centre.strength - span, centre.strength + span, sStep, 1, MAX_STRENGTH)) {
    for (const x of range(centre.x - fSpan, centre.x + fSpan, fStep, 0.1, 0.9)) {
      for (const y of range(centre.y - fSpan, centre.y + fSpan, fStep, 0.1, 0.9)) {
        const error = mismatch(wide, close, { strength, x, y }, pixelStep)
        if (error < best.error) best = { guess: { strength, x, y }, error }
      }
    }
  }
  return best
}

/** How much closer the picture after a cut is than the one before (1.12 = 12% closer, either way round); undefined when the cut is not a punch-in. Pure. */
export function punchIn(before: GreyFrame, after: GreyFrame): number | undefined {
  const still = mismatch(before, after, { strength: 1, x: 0.5, y: 0.5 }, 1)
  // a punch-in (after is closer) or a punch-out (before was closer): the same zoom, seen from the other side
  const ways: readonly (readonly [GreyFrame, GreyFrame])[] = [[before, after], [after, before]]
  const fits = ways.map(([wide, close]) => {
    // a coarse look over every strength and focus on frames half the size, then a fine one around the best on every pixel
    // (skipping pixels instead aliases with sharp edges: it read a 6% zoom as 6.8%)
    const coarse = search(shrink(wide, 2), shrink(close, 2), { strength: 1, x: 0.5, y: 0.5 }, MAX_STRENGTH, 0.01, 0.4, 0.1, 1)
    return search(wide, close, coarse.guess, 0.01, 0.001, 0.05, 0.025, 1)
  })
  const best = fits.reduce((a, b) => (b.error < a.error ? b : a))
  return best.guess.strength >= MIN_STRENGTH && best.error <= still * EXPLAINED ? best.guess.strength : undefined
}
