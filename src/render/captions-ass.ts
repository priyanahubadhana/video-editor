import type { CaptionLine } from '../domain/caption-lines.ts'
import { CAPTION_COLOURS, CAPTION_FONT, LANDSCAPE_LAYOUT, LINE_BOX_EM, PILL, textWidthPx } from '../domain/caption-style.ts'

export interface VideoSize { readonly width: number; readonly height: number }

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

/** The captions as an ASS subtitle file for ffmpeg's `ass` filter. Pure. */
export function buildAss(lines: readonly CaptionLine[], size: VideoSize): string {
  const layout = LANDSCAPE_LAYOUT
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
    `Style: Caption,${CAPTION_FONT.family},${Math.round(layout.sizePx * LINE_BOX_EM)},${assColour(CAPTION_COLOURS.ink)},${assColour(CAPTION_COLOURS.ink)},&H00000000,&H00000000,${CAPTION_FONT.bold ? -1 : 0},0,0,0,100,100,0,0,1,0,0,5,0,0,0,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...lines.flatMap((line) => {
      const centreX = Math.round(size.width / 2)
      const centreY = Math.round(size.height * layout.centerY)
      const when = `${assTime(line.start)},${assTime(line.end)}`
      const pillWidth = Math.round(textWidthPx(line.text, layout.sizePx) + 2 * PILL.padX * layout.sizePx)
      const pillHeight = Math.round(PILL.height * layout.sizePx)
      const pill = `Dialogue: 0,${when},Caption,,0,0,0,,{\\an7\\pos(${centreX - Math.round(pillWidth / 2)},${centreY - Math.round(pillHeight / 2)})\\bord0\\shad0\\1c${assColour(CAPTION_COLOURS.pill).replace('&H00', '&H')}&\\p1}${roundedRectangle(pillWidth, pillHeight, Math.round(PILL.radius * layout.sizePx))}{\\p0}`
      const text = `Dialogue: 1,${when},Caption,,0,0,0,,{\\an5\\pos(${centreX},${centreY})}${line.text}`
      return [pill, text]
    }),
    '',
  ].join('\n')
}
