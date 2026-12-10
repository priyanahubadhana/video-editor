import type { CaptionLine } from '../domain/caption-lines.ts'
import { CAPTION_COLOURS, CAPTION_FONT, LANDSCAPE_LAYOUT } from '../domain/caption-style.ts'

export interface VideoSize { readonly width: number; readonly height: number }

/** ASS writes colours as &HAABBGGRR (alpha 00 = solid). */
function assColour(rgbHex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => rgbHex.slice(at, at + 2).toUpperCase())
  return `&H00${b}${g}${r}`
}

/** The captions as an ASS subtitle file for ffmpeg's `ass` filter. Pure. */
export function buildAss(_lines: readonly CaptionLine[], size: VideoSize): string {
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
    `Style: Caption,${CAPTION_FONT.family},${layout.sizePx},${assColour(CAPTION_COLOURS.ink)},${assColour(CAPTION_COLOURS.ink)},&H00000000,&H00000000,${CAPTION_FONT.bold ? -1 : 0},0,0,0,100,100,0,0,1,0,0,5,0,0,0,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    '',
  ].join('\n')
}
