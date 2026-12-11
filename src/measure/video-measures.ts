import type { CaptionsSeen } from '../domain/caption-frames.ts'

/**
 * What was measured in one video (a reference video for learn, the owner's edit for compare): plain numbers, no style in them.
 * A number that could not be seen (no audio, no joins) is absent. Times in seconds.
 */
export interface VideoMeasures {
  /** The file name, for the report. */
  readonly name: string
  readonly seconds: number
  /** The length of each pause kept at a join (a shot change inside a silence). */
  readonly cutPauses: readonly number[]
  /** How many joins (shot changes, and punch-ins in pauses) the picture has. */
  readonly shotChanges: number
  /** How much closer each punch-in at a join was (1.12 = 12% closer). */
  readonly punches: readonly number[]
  /** Spoken words heard (fillers left out); absent when there is no audio. */
  readonly words?: number
  /** Integrated loudness, LUFS; absent when there is no audio. */
  readonly lufs?: number
  /** The caption look; absent when no captions were seen. */
  readonly captions?: CaptionsSeen
  /** Boxed text that stayed on screen too long to be captions (chapter titles) was seen. */
  readonly titles?: boolean
  /** The picture's look (signalstats); absent when it was not read. */
  readonly look?: PictureLook
  /** What the video was looked at for and seen not to have: no captions in its frames, or joins with no punch-in at any; absent when it was not looked for. */
  readonly absent?: readonly Absence[]
}

/** Something a video can be seen not to have, which is not the same as not measured. */
export type Absence = 'captions' | 'zoom'

/**
 * The picture's look, averaged over sampled frames, from ffmpeg's signalstats. Shares from 0 to 1, except warmth.
 * In the report only: the editor has no colour grade step yet.
 */
export interface PictureLook {
  /** Mean brightness (luma), 0 black to 1 white. */
  readonly brightness: number
  /** How far apart the dark and light parts are (the 10th to the 90th percentile of luma), 0 flat to 1 full range. */
  readonly contrast: number
  /** Mean colour strength, 0 grey to 1 full. */
  readonly saturation: number
  /** Red against blue (the mean of Cr minus Cb, 0 to 255 steps): above 0 warm, below 0 cool. */
  readonly warmth: number
}

/** A reference video that was left out, and why, in plain words. */
export interface SkippedVideo { readonly name: string; readonly reason: string }
