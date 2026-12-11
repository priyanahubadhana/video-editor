import { readVideo } from '../measure/measures.ts'
import type { SkippedVideo, VideoMeasures } from '../measure/video-measures.ts'
import { aggregate } from './learn/aggregate.ts'
import { learnedPreset, type LearnedPreset } from './learn/preset.ts'
import { learnReport } from './learn/report.ts'

export type { Absence, SkippedVideo, VideoMeasures } from '../measure/video-measures.ts'
export type { LearnedCaption, LearnedLayout, LearnedPreset } from './learn/preset.ts'

/** A learned style: the preset to save as JSON, and the plain-words report card. */
export interface LearnedStyle { readonly preset: LearnedPreset; readonly report: string }

/** Turns the measures of the reference videos into a preset and a report: each video read through the measuring table, the readings taken together, then the preset and the report made of them. Pure. */
export function learnStyle(id: string, videos: readonly VideoMeasures[], skipped: readonly SkippedVideo[] = []): LearnedStyle {
  const learned = aggregate(videos.map(readVideo))
  const { preset, base } = learnedPreset(id, learned)
  return { preset, report: learnReport({ id, videos, skipped, learned, preset, base }) }
}
