import { MEASURES, colourIn, numberIn, readVideo, type ColourMeasure, type NumberMeasure, type VideoReading, type WhenAbsent } from '../measure/measures.ts'
import type { Absence, VideoMeasures } from '../measure/video-measures.ts'
import { deltaE } from './colour.ts'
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
const MANY_TOLERANCES = 3

/** 1 inside the tolerance (an `off` of 1 or less, in tolerances), falling to 0 at four tolerances. */
const closeness = (off: number): number => Math.max(0, Math.min(1, 1 - (Math.abs(off) - 1) / MANY_TOLERANCES))

/** A ΔE (CIE76) under this is the same colour for our purpose. */
const SAME_COLOUR = 10

/** The row for a video seen not to have what the style has (scored 0, saying what to add), or seen not to have what the style has not either (close). */
function absentRow(what: string, wanted: string, { video, add, styleHasIt }: WhenAbsent, style: Style): CompareRow {
  return styleHasIt(style) ? { what, style: wanted, video, verdict: add, closeness: 0 } : { what, style: video, video, verdict: 'close', closeness: 1 }
}

/** The row for a video that has what the style says it has not (scored 0); undefined when the style has it, or its own value already tells the difference. */
function unwantedRow(what: string, video: string | undefined, gone: WhenAbsent | undefined, style: Style): CompareRow | undefined {
  if (gone?.unwanted === undefined || video === undefined || gone.styleHasIt(style)) return undefined
  return { what, style: gone.video, video, verdict: gone.unwanted, closeness: 0 }
}

/** What the Style column says for a field: the style's value, or the plain word when the style does without the thing (its unused look is not shown). */
const styleShows = (gone: WhenAbsent | undefined, style: Style, value: string): string => (gone !== undefined && !gone.styleHasIt(style) ? gone.video : value)

/** A number against the style's: close inside the tolerance, then "a bit" or "much" more or less. Undefined when the style gives nothing to compare with. */
function numberRow(measure: NumberMeasure, reading: VideoReading, absent: readonly Absence[], style: Style): CompareRow | undefined {
  const compare = measure.compare
  if (compare === undefined) return undefined
  const what = measure.what ?? measure.name
  const video = numberIn(reading, measure)
  const gone = measure.whenAbsent
  // a style with none of it has no number to compare with, so this comes before asking it for one
  const unwanted = unwantedRow(what, video === undefined ? undefined : measure.show(video), gone, style)
  if (unwanted !== undefined) return unwanted
  const wanted = compare.fromStyle(style)
  if (wanted === undefined) return undefined
  // seen not to have it comes first: a video with no zoom reads as no punch-in, which learn keeps but compare tells as missing
  if (gone !== undefined && absent.includes(gone.absence)) return absentRow(what, measure.show(wanted), gone, style)
  if (video === undefined) return { what, style: styleShows(gone, style, measure.show(wanted)), video: 'not seen', verdict: 'not seen' }
  const off = (video - wanted) / compare.tolerance.scale(wanted) / compare.tolerance.within
  const verdict = Math.abs(off) <= 1 ? 'close' : (off > 0 ? compare.verdict.more : compare.verdict.less)[Math.abs(off) > MANY_TOLERANCES ? 1 : 0]
  return { what, style: measure.show(wanted), video: measure.show(video), verdict, closeness: closeness(off) }
}

/** A colour against the style's: close when the two look no more than ΔE 10 apart. */
function colourRow(measure: ColourMeasure, reading: VideoReading, absent: readonly Absence[], style: Style): CompareRow {
  const what = measure.what ?? measure.name
  const wanted = measure.compare.fromStyle(style)
  const video = colourIn(reading, measure)
  const gone = measure.whenAbsent
  const unwanted = unwantedRow(what, video, gone, style)
  if (unwanted !== undefined) return unwanted
  if (video === undefined && gone !== undefined && absent.includes(gone.absence)) return absentRow(what, wanted, gone, style)
  if (video === undefined) return { what, style: styleShows(gone, style, wanted), video: 'not seen', verdict: 'not seen' }
  const off = deltaE(wanted, video) / SAME_COLOUR
  return { what, style: wanted, video, verdict: off <= 1 ? 'close' : `${what} differs`, closeness: closeness(off) }
}

/** Compares one video's measures with a style, measure by measure, through the same table learn uses (the video's caption layout against the style's own for it). Pure. */
export function compare(measures: VideoMeasures, style: Style): Comparison {
  const reading = readVideo(measures)
  const layout = measures.captions?.layout ?? 'landscape'
  const rows = MEASURES.flatMap((measure) => {
    if (measure.layout !== undefined && measure.layout !== layout) return []
    const absent = measures.absent ?? []
    const each = measure.kind === 'number' ? numberRow(measure, reading, absent, style) : colourRow(measure, reading, absent, style)
    return each === undefined ? [] : [each]
  })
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
