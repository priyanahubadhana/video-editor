import type { CaptionLine } from '../domain/caption-lines.ts'
import type { VideoSize } from '../domain/video-size.ts'
import { CAPTION_FONT, DEFAULT_CAPTION_LOOK, LINE_BOX_EM, PILL, UNDERLINE, captionPlacementFor, textWidthPx, type CaptionLayout, type CaptionLook } from '../domain/caption-style.ts'

/** ASS writes colours as &HAABBGGRR (alpha 00 = solid). */
function assColour(rgbHex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => rgbHex.slice(at, at + 2).toUpperCase())
  return `&H00${b}${g}${r}`
}

const pad = (value: number): string => String(value).padStart(2, '0')

/** Seconds (float) to ASS's H:MM:SS.cc: the one place seconds become centiseconds. */
function assTime(seconds: number): string {
  const total = Math.round(seconds * 100)
  return `${Math.floor(total / 360_000)}:${pad(Math.floor(total / 6000) % 60)}:${pad(Math.floor(total / 100) % 60)}.${pad(total % 100)}`
}

/** A rounded rectangle `width` x `height` with corner radius `radius`, as an ASS drawing (origin at its top left). */
function roundedRectangle(width: number, height: number, radius: number): string {
  const k = Math.round(radius * 0.4477) // distance from the corner at which a cubic curve's control points sit (1 - 0.5523 of the radius)
  const [w, h, r] = [width, height, radius]
  return [
    `m ${r} 0`, `l ${w - r} 0`, `b ${w - k} 0 ${w} ${k} ${w} ${r}`,
    `l ${w} ${h - r}`, `b ${w} ${h - k} ${w - k} ${h} ${w - r} ${h}`,
    `l ${r} ${h}`, `b ${k} ${h} 0 ${h - k} 0 ${h - r}`,
    `l 0 ${r}`, `b 0 ${k} ${k} 0 ${r} 0`,
  ].join(' ')
}

/** Text as ASS shows it literally: braces escaped, and a word joiner after each backslash so "\\N" or "\\h" in a word can't become a line break or space. */
const assText = (text: string): string => text.replace(/\\/g, '\\\u2060').replace(/[{}]/g, (c) => `\\${c}`)

/** An inline colour override for the text that follows (\1c takes BBGGRR with no alpha). */
const colourTag = (rgbHex: string): string => `{\\1c${assColour(rgbHex).replace('&H00', '&H')}&}`

/** One stretch of a line during which the same word (or none) is highlighted. Times in seconds. */
interface Stretch { readonly start: number; readonly end: number; readonly active: number | undefined }

/** Cuts a line's time at each word's start and end, so exactly one word is active inside its own times. */
function stretches(line: CaptionLine): Stretch[] {
  const edges = [line.start, line.end, ...line.words.flatMap((word) => [word.start, word.end])]
    .filter((at) => at >= line.start && at <= line.end)
    .sort((a, b) => a - b)
  const cuts = edges.filter((at, i) => i === 0 || at > (edges[i - 1] ?? at))
  return cuts.slice(0, -1).map((start, i) => {
    const end = cuts[i + 1] ?? line.end
    const index = line.words.findIndex((word) => word.start <= start && end <= word.end)
    return { start, end, active: index < 0 ? undefined : index }
  })
}

/** The horizontal band (pixels from the left edge) that pill and text must stay inside. */
export interface SafeArea { readonly left: number; readonly right: number }

/** The sizes, as shares of the layout's size, a line may drop to when it does not fit: a few fixed steps, so sizes do not drift line by line. */
const SIZE_STEPS = [1, 0.9, 0.8] as const

/** The text size for a line: the first of the layout's size steps at which text plus pill padding fits the safe area, else the largest whole size that fits. */
function fittedSizePx(text: string, sizePx: number, safeArea: SafeArea): number {
  const available = safeArea.right - safeArea.left
  const perPx = textWidthPx(text, 1) + 2 * PILL.padX
  const step = SIZE_STEPS.map((share) => Math.round(sizePx * share)).find((candidate) => perPx * candidate <= available)
  return step ?? Math.max(1, Math.floor(available / perPx))
}

/** A line is wrapped rather than shrunk when shrinking would take it below this share of the layout's size. */
const SHRINK_LIMIT = 0.8
/** The gap between two stacked pills, in em. */
const ROW_GAP = 0.1

/** One pill's worth of a caption: a line, or half of one that was wrapped. */
interface Row { readonly line: CaptionLine; readonly sizePx: number; readonly centreY: number }

/** Splits a line in two at the word boundary that makes the halves' widths most alike. A line of one word can't be split. */
function wrapLine(line: CaptionLine): [CaptionLine, CaptionLine] | undefined {
  const tokens = line.words.length > 1 ? line.words.map((word) => word.text) : line.text.split(' ')
  if (tokens.length < 2) return undefined
  const widthAt = (at: number): number => Math.max(textWidthPx(tokens.slice(0, at).join(' '), 1), textWidthPx(tokens.slice(at).join(' '), 1))
  let best = 1
  for (let at = 2; at < tokens.length; at++) if (widthAt(at) < widthAt(best)) best = at
  const half = (from: number, to: number): CaptionLine => {
    const words = line.words.length > 1 ? line.words.slice(from, to) : []
    return { text: tokens.slice(from, to).join(' '), start: line.start, end: line.end, words }
  }
  return [half(0, best), half(best, tokens.length)]
}

/** Lays a caption line out as one row, or as two stacked rows of one size when one row would shrink below SHRINK_LIMIT. */
function rowsFor(line: CaptionLine, layout: CaptionLayout, centreY: number, safeArea: SafeArea): Row[] {
  const single = fittedSizePx(line.text, layout.sizePx, safeArea)
  const halves = layout.wraps && single < layout.sizePx * SHRINK_LIMIT ? wrapLine(line) : undefined
  if (halves === undefined) return [{ line, sizePx: single, centreY }]
  const sizePx = Math.min(...halves.map((half) => fittedSizePx(half.text, layout.sizePx, safeArea)))
  const step = (PILL.height + ROW_GAP) * sizePx
  return halves.map((half, i) => ({ line: half, sizePx, centreY: Math.round(centreY + (i - 0.5) * step) }))
}

/** The captions as an ASS subtitle file for ffmpeg's `ass` filter. Pure. */
export function buildAss(lines: readonly CaptionLine[], size: VideoSize, { look = DEFAULT_CAPTION_LOOK, safeArea: safeAreaOverride }: { readonly look?: CaptionLook; readonly safeArea?: SafeArea } = {}): string {
  const { layout, safeArea: placedArea } = captionPlacementFor(size, look)
  const { colours } = look
  const safeArea = safeAreaOverride ?? placedArea
  const rows = lines.flatMap((line) => rowsFor(line, layout, Math.round(size.height * layout.centerY), safeArea))
  const styleFor = (sizePx: number): string => (sizePx === layout.sizePx ? 'Caption' : `Caption${sizePx}`)
  const styleRow = (sizePx: number): string => `Style: ${styleFor(sizePx)},${CAPTION_FONT.family},${Math.round(sizePx * LINE_BOX_EM)},${assColour(colours.ink)},${assColour(colours.ink)},&H00000000,&H00000000,${CAPTION_FONT.bold ? -1 : 0},0,0,0,100,100,0,0,1,0,0,5,0,0,0,1`
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${size.width}`,
    `PlayResY: ${size.height}`,
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    ...[...new Set([layout.sizePx, ...rows.map((row) => row.sizePx)])].map(styleRow),
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...rows.flatMap(({ line, sizePx, centreY }) => {
      const style = styleFor(sizePx)
      const centreX = Math.round((safeArea.left + safeArea.right) / 2)
      const when = `${assTime(line.start)},${assTime(line.end)}`
      const pillWidth = Math.round(textWidthPx(line.text, sizePx) + 2 * PILL.padX * sizePx)
      const pillHeight = Math.round(PILL.height * sizePx)
      const pill = `Dialogue: 0,${when},${style},,0,0,0,,{\\an7\\pos(${centreX - Math.round(pillWidth / 2)},${centreY - Math.round(pillHeight / 2)})\\bord0\\shad0\\1c${assColour(colours.pill).replace('&H00', '&H')}&\\p1}${roundedRectangle(pillWidth, pillHeight, Math.round(PILL.radius * sizePx))}{\\p0}`
      const texts = stretches(line).map(({ start, end, active }) => {
        const body = active === undefined ? assText(line.text) : line.words.map((word, i) => (i === active ? `${colourTag(colours.active)}${assText(word.text)}${colourTag(colours.ink)}` : assText(word.text))).join(' ')
        return `Dialogue: 1,${assTime(start)},${assTime(end)},${style},,0,0,0,,{\\an5\\pos(${centreX},${centreY})}${body}`
      })
      const lineLeft = centreX - textWidthPx(line.text, sizePx) / 2
      const bars = stretches(line).flatMap(({ start, end, active }) => {
        if (active === undefined) return []
        const before = line.words.slice(0, active).map((word) => word.text).join(' ')
        const [, leading = '', letters = ''] = /^([^\p{L}\p{N}]*)(.*?)[^\p{L}\p{N}]*$/su.exec(line.words[active]?.text ?? '') ?? []
        const left = lineLeft + textWidthPx(`${active === 0 ? '' : `${before} `}${leading}`, sizePx)
        const width = Math.round(textWidthPx(letters, sizePx))
        const thickness = Math.round(UNDERLINE.thickness * sizePx)
        return [`Dialogue: 0,${assTime(start)},${assTime(end)},${style},,0,0,0,,{\\an7\\pos(${Math.round(left)},${centreY + Math.round(UNDERLINE.below * sizePx)})\\bord0\\shad0\\1c${assColour(colours.underline).replace('&H00', '&H')}&\\p1}${roundedRectangle(width, thickness, Math.floor(thickness / 2))}{\\p0}`]
      })
      return [pill, ...bars, ...texts]
    }),
    '',
  ].join('\n')
}

/** A path as a filter option value: escaped for the option level (\\ ' :) and then for the filter graph level (\\ ' , ; [ ]), as the ffmpeg-filters manual says. Windows backslashes become slashes first. */
function escapeFilterValue(path: string): string {
  return path.replace(/\\/g, '/').replace(/[\\':]/g, '\\$&').replace(/[\\',;[\]]/g, '\\$&')
}

/** The ffmpeg filter that burns the ASS file `ass` onto the picture, with the fonts in `fontsDir`. Pure. */
export function subtitlesFilter(ass: string, fontsDir: string): string {
  return `ass=filename=${escapeFilterValue(ass)}:fontsdir=${escapeFilterValue(fontsDir)}`
}
