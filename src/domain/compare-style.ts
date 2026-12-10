import { deltaE } from './delta-e.ts'
import { learnStyle, type LearnedCaption, type VideoMeasures } from './learn-style.ts'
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

/** What to say when the video's number is over (`more`) or under (`less`) the style's: a bit, or much. */
interface Words { readonly more: readonly [bit: string, much: string]; readonly less: readonly [bit: string, much: string] }

/**
 * One number against the style's: `scale` is the unit the difference is measured in (the style's own number, but never near zero: a style with no zoom must not divide by zero) and `tolerance` how many of them off is still close.
 * Closeness is 1 inside the tolerance and falls to 0 at four tolerances.
 */
function row(what: string, style: number, video: number | undefined, scale: number, tolerance: number, show: (value: number) => string, words: Words): CompareRow {
  if (video === undefined) return { what, style: show(style), video: 'not seen', verdict: 'not seen' }
  const off = (video - style) / scale / tolerance
  const verdict = Math.abs(off) <= 1 ? 'close' : (off > 0 ? words.more : words.less)[Math.abs(off) > MUCH ? 1 : 0]
  return { what, style: show(style), video: show(video), verdict, closeness: closeness(off) }
}

/** 1 inside the tolerance (an `off` of 1 or less, in tolerances), falling to 0 at four tolerances. */
const closeness = (off: number): number => Math.max(0, Math.min(1, 1 - (Math.abs(off) - 1) / MUCH))

/**
 * A row for something the video was seen not to have: a difference (closeness 0, and what to add) when the style has it, close when it does not either.
 * Unlike "not seen", it counts in the score.
 */
function absentRow({ what, style }: CompareRow, styleHasIt: boolean, video: string, add: string): CompareRow {
  return styleHasIt ? { what, style, video, verdict: add, closeness: 0 } : { what, style, video, verdict: 'close', closeness: 1 }
}

/** A ΔE (CIE76) under this is the same colour for our purpose. */
const SAME_COLOUR = 10

/** A colour against the style's: close when the two look no more than ΔE 10 apart. */
function colourRow(what: string, style: string, video: string | undefined): CompareRow {
  if (video === undefined) return { what, style, video: 'not seen', verdict: 'not seen' }
  const off = deltaE(style, video) / SAME_COLOUR
  return { what, style, video, verdict: off <= 1 ? 'close' : `${what} differs`, closeness: closeness(off) }
}

const secondsText = (value: number): string => `${Math.round(value * 100) / 100} s`

const percentCloser = (value: number): string => `${Math.round(value * 100)}% closer`

const percentDown = (value: number): string => `${Math.round(value * 100)}% down`

/** The caption rows: the video's caption layout (landscape or Shorts) against the style's own for that layout. */
function captionRows(seen: LearnedCaption | undefined, style: Style): CompareRow[] {
  const which = seen?.shorts !== undefined && seen.landscape === undefined ? 'shorts' : 'landscape'
  const video = seen?.[which]
  const wanted = style.caption[which]
  return [
    // 3% of the frame, whatever its size
    row('caption height', wanted.centerY, video?.centerY, 1, 0.03, percentDown, { more: ['captions lower', 'captions much lower'], less: ['captions higher', 'captions much higher'] }),
    row('caption size', wanted.sizePx, video?.sizePx, wanted.sizePx, 0.2, (value) => `${Math.round(value)} px`, { more: ['captions a bit big', 'captions much bigger'], less: ['captions a bit small', 'captions much smaller'] }),
    colourRow('caption box colour', style.caption.colours.pill, seen?.colours.pill),
    colourRow('caption text colour', style.caption.colours.ink, seen?.colours.ink),
  ]
}

/** Compares one video's measures with a style, field by field. Pure. */
export function compare(measures: VideoMeasures, style: Style): Comparison {
  // what the video's own numbers would be as a preset: the same reading `learn` makes of one video
  const seen = learnStyle('this-video', [measures]).preset
  const stylePause = style.cut.padding * 2
  const videoPause = seen.cut === undefined ? undefined : seen.cut.padding * 2
  // how much closer, so zooms compare on the zoom itself, not on the strength number around 1
  const zoom = seen.zoom === undefined ? undefined : seen.zoom.strength - 1
  const zoomRow = row('punch-in zoom', style.zoom.strength - 1, zoom, Math.max(style.zoom.strength - 1, 0.02), 0.2, percentCloser, { more: ['zoom a bit big', 'zoom much bigger'], less: ['zoom a bit small', 'zoom much smaller'] })
  const rows = [
    row('pause kept at a cut', stylePause, videoPause, Math.max(stylePause, 0.05), 0.15, secondsText, { more: ['pauses a bit long', 'pauses much longer'], less: ['pauses a bit short', 'pauses much shorter'] }),
    zoom === undefined && measures.absent?.includes('zoom') === true ? absentRow(zoomRow, style.zoom.strength > 1, 'no zoom', 'add punch-in zooms') : zoomRow,
    // every style captions (its caption look), so captions seen absent are always a difference
    ...captionRows(seen.caption, style).map((each) => (measures.absent?.includes('captions') === true ? absentRow(each, true, 'no captions', 'add captions') : each)),
  ]
  const scored = rows.flatMap((each) => (each.closeness === undefined ? [] : [each.closeness]))
  // fields that were not seen leave the score alone: it says how close the seen ones are
  return { rows, ...(scored.length === 0 ? {} : { score: Math.round((100 * scored.reduce((sum, value) => sum + value, 0)) / scored.length) }) }
}

/** The comparison as a short plain table with its score line on top. Pure. */
export function compareText(videoName: string, styleId: string, { rows, score }: Comparison): string {
  const table = [['What', 'Style', 'This video', 'Verdict'], ...rows.map((each) => [each.what, each.style, each.video, each.verdict])]
  const widths = [0, 1, 2].map((column) => Math.max(...table.map((line) => (line[column] ?? '').length)) + 2)
  const lines = table.map((line) => line.map((cell, column) => (column === 3 ? cell : cell.padEnd(widths[column] ?? 0))).join(''))
  return [`${videoName} against ${styleId}: ${score === undefined ? 'no score (nothing could be measured)' : `${score} out of 100`}`, '', ...lines].join('\n')
}

/** The comparison as a Markdown report: a heading, the score and a table. Pure. */
export function compareMarkdown(videoName: string, styleId: string, { rows, score }: Comparison): string {
  return [
    `# Compare: ${videoName} against ${styleId}`,
    '',
    score === undefined ? 'No score: nothing could be measured.' : `Score: ${score} out of 100.`,
    '',
    '| What | Style | This video | Verdict |',
    '| --- | --- | --- | --- |',
    ...rows.map((each) => `| ${each.what} | ${each.style} | ${each.video} | ${each.verdict} |`),
    '',
  ].join('\n')
}
