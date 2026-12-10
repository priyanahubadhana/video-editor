import { MAX_ZOOM_STRENGTH } from './zoom-plan.ts'
import { DEFAULT_STYLE, STYLES, STYLE_PRESET_VERSION, type CutNumbers, type Style } from './style.ts'

/** What was measured in one reference video. A number that could not be seen (no audio, no cuts) is absent. Times in seconds. */
export interface VideoMeasures {
  /** The file name, for the report. */
  readonly name: string
  readonly seconds: number
  /** The length of each pause kept at a cut (a shot change inside a silence). */
  readonly cutPauses: readonly number[]
  /** How many shot changes the picture has. */
  readonly shotChanges: number
  /** How much closer each punch-in at a shot change was (1.12 = 12% closer). */
  readonly punches: readonly number[]
  /** Spoken words heard (fillers left out); absent when there is no audio. */
  readonly words?: number
  /** Integrated loudness, LUFS; absent when there is no audio. */
  readonly lufs?: number
}

/** A style preset as `parseStyle` reads it: only the fields that were learned; the rest come from `extends`. */
export interface LearnedPreset {
  readonly id: string
  readonly version: number
  readonly extends: string
  readonly cut?: { readonly minSilence: number; readonly padding: number }
  readonly zoom?: { readonly strength: number }
}

/** A learned style: the preset to save as JSON, and the plain-words report card. */
export interface LearnedStyle { readonly preset: LearnedPreset; readonly report: string }

/** Turns the measures of the reference videos into a preset and a report. Pure. */
export function learnStyle(id: string, videos: readonly VideoMeasures[]): LearnedStyle {
  const pause = median(videos.map((video) => median(video.cutPauses)).filter(isNumber))
  const padding = pause === undefined ? undefined : pause / 2
  const cut = padding === undefined ? {} : { cut: { minSilence: round(minSilenceFor(padding)), padding: round(padding) } }
  const punch = median(videos.map((video) => median(video.punches)).filter(isNumber))
  const zoom = punch === undefined ? {} : { zoom: { strength: round(Math.min(MAX_ZOOM_STRENGTH, Math.max(1, punch))) } }
  const base = padding === undefined ? DEFAULT_STYLE : closestInPace(padding)
  return { preset: { id, version: STYLE_PRESET_VERSION, extends: base.id, ...cut, ...zoom }, report: '' }
}

/** The built-ins' cut numbers, by padding. */
const BUILT_IN_CUTS: readonly CutNumbers[] = [...STYLES.values()].map((style) => style.cut).sort((a, b) => a.padding - b.padding)

/**
 * The shortest pause to cut, for a padding. A finished video never shows the pauses that were cut, so this follows the built-in styles:
 * on the straight line between the two built-ins whose paddings lie either side, and past the end ones at the end one's ratio.
 */
function minSilenceFor(padding: number): number {
  const first = BUILT_IN_CUTS[0]
  const last = BUILT_IN_CUTS[BUILT_IN_CUTS.length - 1]
  if (first === undefined || last === undefined) throw new Error('There are no built-in styles')
  if (padding <= first.padding) return padding * (first.minSilence / first.padding)
  if (padding >= last.padding) return padding * (last.minSilence / last.padding)
  const above = BUILT_IN_CUTS.findIndex((cut) => cut.padding >= padding)
  const low = BUILT_IN_CUTS[above - 1] ?? first
  const high = BUILT_IN_CUTS[above] ?? last
  return low.minSilence + ((padding - low.padding) / (high.padding - low.padding)) * (high.minSilence - low.minSilence)
}

/** The built-in style whose padding is nearest, by ratio (0.08 is nearer 0.06 than 0.12). */
function closestInPace(padding: number): Style {
  const distance = (style: Style): number => Math.abs(Math.log(padding / style.cut.padding))
  return [...STYLES.values()].reduce((best, style) => (distance(style) < distance(best) ? style : best))
}

const isNumber = (value: number | undefined): value is number => value !== undefined

/** The middle value (the mean of the two middle ones for an even count); undefined for none. */
function median(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
}

/** Two decimals: what a preset needs, and what a person reads. */
const round = (value: number): number => Math.round(value * 100) / 100
