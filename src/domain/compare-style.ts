import { learnStyle, type VideoMeasures } from './learn-style.ts'
import type { Style } from './style.ts'

/** One line of the comparison: what was measured, the style's value, this video's value and a plain verdict. */
export interface CompareRow {
  readonly what: string
  readonly style: string
  readonly video: string
  readonly verdict: string
  /** How close this video is to the style on this field, 0 to 1; absent when the field was not seen. */
  readonly closeness?: number
}

/** The rows, and the overall score 0 to 100 (absent when nothing could be measured). */
export interface Comparison { readonly rows: readonly CompareRow[]; readonly score?: number }

/** A difference of more than this many tolerances is "much", not "a bit". */
const MUCH = 3

/**
 * One number against the style's: `size` is how far apart they are, `tolerance` how far is still close (same unit).
 * Closeness is 1 inside the tolerance and falls to 0 at four tolerances.
 */
function row(what: string, style: number, video: number | undefined, size: number, tolerance: number, show: (value: number) => string, words: Words): CompareRow {
  if (video === undefined) return { what, style: show(style), video: 'not seen', verdict: 'not seen' }
  const off = size / tolerance
  const verdict = Math.abs(off) <= 1 ? 'close' : (off > 0 ? words.more : words.less)[Math.abs(off) > MUCH ? 1 : 0]
  return { what, style: show(style), video: show(video), verdict, closeness: Math.max(0, Math.min(1, 1 - (Math.abs(off) - 1) / MUCH)) }
}

const secondsText = (value: number): string => `${Math.round(value * 100) / 100} s`

const percentCloser = (value: number): string => `${Math.round(value * 100)}% closer`

/** Compares one video's measures with a style, field by field. Pure. */
export function compare(measures: VideoMeasures, style: Style): Comparison {
  // what the video's own numbers would be as a preset: the same reading `learn` makes of one video
  const seen = learnStyle('this-video', [measures]).preset
  const stylePause = style.cut.padding * 2
  const videoPause = seen.cut === undefined ? undefined : seen.cut.padding * 2
  // how much closer, so zooms compare on the zoom itself, not on the strength number around 1
  const zoom = seen.zoom === undefined ? undefined : seen.zoom.strength - 1
  const rows = [
    row('pause kept at a cut', stylePause, videoPause, (videoPause ?? 0) / stylePause - 1, 0.15, secondsText, { more: ['pauses a bit long', 'pauses much longer'], less: ['pauses a bit short', 'pauses much shorter'] }),
    row('punch-in zoom', style.zoom.strength - 1, zoom, (zoom ?? 0) / (style.zoom.strength - 1) - 1, 0.2, percentCloser, { more: ['zoom a bit big', 'zoom much bigger'], less: ['zoom a bit small', 'zoom much smaller'] }),
  ]
  return { rows }
}
