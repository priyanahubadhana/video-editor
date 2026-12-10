import { STYLE_PRESET_VERSION } from './style.ts'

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
  const cut = pause === undefined ? {} : { cut: { minSilence: 0.5, padding: round(pause / 2) } }
  return { preset: { id, version: STYLE_PRESET_VERSION, extends: 'normal', ...cut }, report: '' }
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
