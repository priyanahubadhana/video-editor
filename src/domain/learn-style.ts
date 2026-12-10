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
  void videos
  return { preset: { id, version: STYLE_PRESET_VERSION, extends: 'normal' }, report: '' }
}
