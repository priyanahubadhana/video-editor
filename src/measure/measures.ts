import { hex, type HexColour, type Rgb } from '../domain/colour.ts'
import { learnedCut } from '../domain/learn/learned-cut.ts'
import { clamp, median, round } from '../domain/stats.ts'
import { REFERENCE_LIMITS, type ReferenceId, type StylePreset, type Style } from '../domain/style.ts'
import { MAX_ZOOM_STRENGTH } from '../domain/zoom-plan.ts'
import type { Absence, PictureLook, VideoMeasures } from './video-measures.ts'

/**
 * The measuring model shared by learn and compare: one entry per thing measured in a video. Each says how to read it from one video's measures,
 * where a learned value goes in a preset, the style's own value, how to show it, how far off is still close and what to say when it is not.
 * learn takes each entry's median over the videos (and its spread); compare reads the same entries from one video against a style.
 */

/** A caption layout: landscape frames, or portrait Shorts. */
export type Layout = 'landscape' | 'shorts'

/** The frame height each caption layout's sizes are given on. */
export const LAYOUT_HEIGHT: Readonly<Record<Layout, number>> = { landscape: 1080, shorts: 1920 }

/** What to say when a video's number is over (`more`) or under (`less`) the style's: a bit, or much. */
export interface VerdictWords { readonly more: readonly [bit: string, much: string]; readonly less: readonly [bit: string, much: string] }

/** How far a video's number may be from the style's and still be close: `within` units of `scale(style's value)` (never near zero: a style with no zoom must not divide by zero). */
export interface Tolerance { readonly scale: (styleValue: number) => number; readonly within: number }

/** What a compare row says when the video was seen not to have the thing (no captions, no zoom); unlike "not seen", it is scored. */
export interface WhenAbsent {
  readonly absence: Absence
  /** The video's cell. */
  readonly video: string
  /** The verdict when the style has the thing. */
  readonly add: string
  /** Whether the style has the thing (a style with no zoom, or no captions, is close to a video with none). */
  readonly styleHasIt: (style: Style) => boolean
  /** The verdict when the video has the thing and the style has not (scored 0); absent when the style's own value already says it (no zoom is a strength of 1). */
  readonly unwanted?: string
  /** What a learned preset holds when most of the videos were seen without it. */
  readonly lacking: PresetPart
}

/** A piece of a preset: the sections a learned value fills (merged section by section). */
export type PresetPart = Omit<StylePreset, 'id' | 'version' | 'extends'>

interface MeasureBase {
  readonly id: string
  /** The name in the report's lists (unsure, spread) and, when there is one, the compare row's. */
  readonly name: string
  /** The compare row's name, when not `name`. */
  readonly what?: string
  /** The caption layout this belongs to; absent: every video. */
  readonly layout?: Layout
  readonly whenAbsent?: WhenAbsent
}

/** A number measured in each video. */
export interface NumberMeasure extends MeasureBase {
  readonly kind: 'number'
  /** This video's value (its median when it gives many); undefined when it did not show it. */
  readonly read: (video: VideoMeasures) => number | undefined
  /** The value as compare shows it. */
  readonly show: (value: number) => string
  /** The value as the report's lists show it, when not `show`. */
  readonly showInReport?: (value: number) => string
  /** Videos that disagree by more than UNSURE_SPREAD make this number unsure. */
  readonly unsure: boolean
  /** When no video showed it, the preset takes it from the built-in it extends, and the report says so. */
  readonly builtInWhenUnseen?: boolean
  /** Where the learned value goes in a preset; absent: the report only. */
  readonly toPreset?: (value: number) => PresetPart
  /** compare: the style's value, how close is close and the words for a difference; absent: no compare row. */
  readonly compare?: { readonly fromStyle: (style: Style) => number | undefined; readonly tolerance: Tolerance; readonly verdict: VerdictWords }
}

/** A colour measured in each video: learned channel by channel, compared by how different the two look (ΔE). */
export interface ColourMeasure extends MeasureBase {
  readonly kind: 'colour'
  readonly read: (video: VideoMeasures) => Rgb | undefined
  readonly toPreset: (value: HexColour) => PresetPart
  readonly compare: { readonly fromStyle: (style: Style) => HexColour }
}

export type Measure = NumberMeasure | ColourMeasure

/** Videos that disagree by more than this share of the median (highest minus lowest) make a number unsure. */
export const UNSURE_SPREAD = 0.25

/** Seconds as a person reads them: 0.12 s, 0.4 s. */
export const seconds = (value: number): string => `${round(value)} s`

const percent = (value: number): string => `${Math.round(value * 100)}%`

/** A learned number kept in the preset's reference numbers (rounded, and inside what a preset may hold), for compare. */
const toReference = (id: ReferenceId) => (value: number): PresetPart => ({ reference: { [id]: clamp(round(value), REFERENCE_LIMITS[id].min, REFERENCE_LIMITS[id].max) } })

/** The pause kept at a join (each video's median). */
export const PAUSE: NumberMeasure = {
  kind: 'number', id: 'pause', name: 'pauses kept at cuts', what: 'pause kept at a cut',
  read: (video) => median(video.cutPauses),
  show: seconds, unsure: true, builtInWhenUnseen: true,
  toPreset: (pause) => { const { minSilence, padding } = learnedCut(pause); return { cut: { minSilence, padding } } },
  compare: {
    fromStyle: (style) => style.cut.padding * 2,
    tolerance: { scale: (pause) => Math.max(pause, 0.05), within: 0.15 },
    verdict: { more: ['pauses a bit long', 'pauses much longer'], less: ['pauses a bit short', 'pauses much shorter'] },
  },
}

/** How much closer a punch-in at a join goes (0.12 for 1.12), so videos are compared on the zoom itself, not on the strength number around 1. */
export const PUNCH: NumberMeasure = {
  kind: 'number', id: 'punch', name: 'punch-in zoom',
  // a video seen to cut without punching in reads 0: no punch-in, which is not the same as not seen
  read: (video) => { const strength = median(video.punches); return strength !== undefined ? strength - 1 : video.absent?.includes('zoom') === true ? 0 : undefined },
  show: (value) => `${Math.round(value * 100)}% closer`, showInReport: (value) => String(round(1 + value)),
  unsure: true, builtInWhenUnseen: true,
  toPreset: (closer) => ({ zoom: { strength: round(clamp(1 + closer, 1, MAX_ZOOM_STRENGTH)) } }),
  whenAbsent: { absence: 'zoom', video: 'no zoom', add: 'add punch-in zooms', styleHasIt: (style) => style.zoom.strength > 1, lacking: { zoom: { strength: 1 } } },
  compare: {
    fromStyle: (style) => style.zoom.strength - 1,
    tolerance: { scale: (closer) => Math.max(closer, 0.02), within: 0.2 },
    verdict: { more: ['zoom a bit big', 'zoom much bigger'], less: ['zoom a bit small', 'zoom much smaller'] },
  },
}

/** The time between joins. */
export const CUT_EVERY: NumberMeasure = {
  kind: 'number', id: 'cutEvery', name: 'time between cuts', what: 'cut rate',
  read: (video) => (video.shotChanges > 0 ? video.seconds / video.shotChanges : undefined),
  show: (value) => `a cut every ${round(value)} s`, showInReport: seconds, unsure: true, toPreset: toReference('cutEvery'),
  compare: {
    fromStyle: (style) => style.reference?.cutEvery,
    tolerance: { scale: (every) => Math.max(every, 0.1), within: 0.2 },
    verdict: { more: ['cuts a bit slower', 'cuts much slower'], less: ['cuts a bit faster', 'cuts much faster'] },
  },
}

/** Words spoken a minute (fillers left out). */
export const PACE: NumberMeasure = {
  kind: 'number', id: 'pace', name: 'words a minute', what: 'pace',
  read: (video) => (video.words === undefined ? undefined : video.words / (video.seconds / 60)),
  show: (value) => `${Math.round(value)} words a minute`, showInReport: (value) => String(Math.round(value)),
  unsure: true, toPreset: toReference('pace'),
  compare: {
    fromStyle: (style) => style.reference?.pace,
    tolerance: { scale: (pace) => Math.max(pace, 1), within: 0.1 },
    verdict: { more: ['speech a bit fast', 'speech much faster'], less: ['speech a bit slow', 'speech much slower'] },
  },
}

/** Integrated loudness. */
export const LOUDNESS: NumberMeasure = {
  kind: 'number', id: 'loudness', name: 'loudness',
  read: (video) => video.lufs,
  show: (value) => `${Math.round(value)} LUFS`, unsure: true, toPreset: toReference('loudness'),
  compare: {
    fromStyle: (style) => style.reference?.loudness,
    // 2 LU either way, whatever the level: loudness is already a log scale
    tolerance: { scale: () => 1, within: 2 },
    verdict: { more: ['a bit loud', 'much louder'], less: ['a bit quiet', 'much quieter'] },
  },
}

/** A style captions (its caption look) unless it says it has none. */
const NO_CAPTIONS: WhenAbsent = { absence: 'captions', video: 'no captions', add: 'add captions', unwanted: 'the style has no captions; this video has them', styleHasIt: (style) => style.noCaptions !== true, lacking: { noCaptions: true } }

/** The caption measures of one layout: its height, text size and words at a time. */
function captionMeasures(layout: Layout): { readonly height: NumberMeasure; readonly size: NumberMeasure; readonly wordsPerLine: NumberMeasure } {
  const prefix = layout === 'shorts' ? 'Shorts caption' : 'caption'
  const shown = (video: VideoMeasures) => (video.captions?.layout === layout ? video.captions : undefined)
  const common = { kind: 'number', layout, whenAbsent: NO_CAPTIONS } as const
  return {
    height: {
      ...common, id: `${layout}CaptionHeight`, name: `${prefix} height`, what: 'caption height',
      read: (video) => shown(video)?.centerY,
      show: (value) => `${percent(value)} down`, showInReport: percent, unsure: true,
      toPreset: (centerY) => ({ caption: { [layout]: { centerY: clamp(round(centerY), 0.01, 1) } } }),
      compare: {
        fromStyle: (style) => style.caption[layout].centerY,
        // 3% of the frame, whatever its size
        tolerance: { scale: () => 1, within: 0.03 },
        verdict: { more: ['captions lower', 'captions much lower'], less: ['captions higher', 'captions much higher'] },
      },
    },
    size: {
      ...common, id: `${layout}CaptionSize`, name: `${prefix} size`, what: 'caption size',
      // in pixels on the layout's own frame (1080 high landscape, 1920 high Shorts), as a preset gives it
      read: (video) => { const captions = shown(video); return captions === undefined ? undefined : captions.size * LAYOUT_HEIGHT[layout] },
      show: (value) => `${Math.round(value)} px`, unsure: true,
      toPreset: (sizePx) => ({ caption: { [layout]: { sizePx: clamp(Math.round(sizePx), 8, 400) } } }),
      compare: {
        fromStyle: (style) => style.caption[layout].sizePx,
        tolerance: { scale: (sizePx) => sizePx, within: 0.2 },
        verdict: { more: ['captions a bit big', 'captions much bigger'], less: ['captions a bit small', 'captions much smaller'] },
      },
    },
    wordsPerLine: {
      ...common, id: `${layout}WordsPerLine`, name: `${prefix} words at a time`, what: 'words per line',
      read: (video) => shown(video)?.wordsPerLine,
      show: (value) => String(Math.round(value)), unsure: true,
      // the caption setting (whole words, inside the editor's limits) and the reference number as measured, for compare
      toPreset: (words) => ({ caption: { [layout]: { limits: { maxWords: clamp(Math.round(words), 1, 10) } } }, ...toReference(`${layout}WordsPerLine`)(words) }),
      compare: {
        fromStyle: (style) => style.reference?.[`${layout}WordsPerLine`],
        // one word either way
        tolerance: { scale: () => 1, within: 1 },
        verdict: { more: ['captions a bit long', 'captions much longer'], less: ['captions a bit short', 'captions much shorter'] },
      },
    },
  }
}

export const LANDSCAPE_CAPTIONS = captionMeasures('landscape')
export const SHORTS_CAPTIONS = captionMeasures('shorts')

/** The caption box's colour, over every video with captions. */
export const CAPTION_BOX: ColourMeasure = {
  kind: 'colour', id: 'captionBox', name: 'caption box colour', whenAbsent: NO_CAPTIONS,
  read: (video) => video.captions?.box,
  toPreset: (pill) => ({ caption: { colours: { pill } } }),
  compare: { fromStyle: (style) => style.caption.colours.pill },
}

/** The caption text's colour; the spoken word takes it too, so it stays readable (its own colour is not learned). */
export const CAPTION_TEXT: ColourMeasure = {
  kind: 'colour', id: 'captionText', name: 'caption text colour', whenAbsent: NO_CAPTIONS,
  read: (video) => video.captions?.text,
  toPreset: (ink) => ({ caption: { colours: { ink, active: ink } } }),
  compare: { fromStyle: (style) => style.caption.colours.ink },
}

/** One number of the picture's look (report only: the editor has no colour grade step yet). */
const lookMeasure = (id: keyof PictureLook, show: (value: number) => string): NumberMeasure => ({
  kind: 'number', id, name: id, read: (video) => video.look?.[id], show, unsure: false,
})

/** A warmth as a signed number of colour steps (red against blue). */
const signed = (value: number): string => `${value >= 0 ? '+' : ''}${Math.round(value)}`

export const BRIGHTNESS = lookMeasure('brightness', percent)
export const CONTRAST = lookMeasure('contrast', percent)
export const SATURATION = lookMeasure('saturation', percent)
export const WARMTH = lookMeasure('warmth', signed)

/** Whether a video shows each thing that can be seen absent: captions read in its frames, a punch-in at a join. */
export const SHOWS: Readonly<Record<Absence, (video: VideoMeasures) => boolean>> = {
  captions: (video) => video.captions !== undefined,
  zoom: (video) => video.punches.length > 0,
}

/** Every measure, in the order the report lists them and compare shows its rows. */
export const MEASURES: readonly Measure[] = [
  PAUSE, PUNCH, CUT_EVERY, PACE, LOUDNESS,
  ...Object.values(LANDSCAPE_CAPTIONS), ...Object.values(SHORTS_CAPTIONS),
  CAPTION_BOX, CAPTION_TEXT,
  BRIGHTNESS, CONTRAST, SATURATION, WARMTH,
]

/** One video read through the table: each measure's value for it, by id (left out when the video did not show it). */
export type VideoReading = ReadonlyMap<string, number | Rgb>

/** Reads one video's measures through the table. Pure. */
export function readVideo(video: VideoMeasures): VideoReading {
  return new Map(MEASURES.flatMap((measure) => { const value = measure.read(video); return value === undefined ? [] : [[measure.id, value] as const] }))
}

/** A number measure's value in a reading. */
export const numberIn = (reading: VideoReading, measure: NumberMeasure): number | undefined => { const value = reading.get(measure.id); return typeof value === 'number' ? value : undefined }

/** A colour measure's value in a reading, as #RRGGBB. */
export const colourIn = (reading: VideoReading, measure: ColourMeasure): HexColour | undefined => { const value = reading.get(measure.id); return typeof value === 'object' ? hex(value) : undefined }
