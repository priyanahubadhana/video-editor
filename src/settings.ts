export type CutStyleName = 'normal'

/** The numbers that decide what counts as a pause and how much to keep around speech. */
export interface CutSettings {
  readonly style: CutStyleName
  readonly noiseDb: number
  /** Minimum silence length, seconds. */
  readonly minSilence: number
  /** Kept before and after each speech part, seconds. */
  readonly padding: number
}

export const NORMAL_SETTINGS: CutSettings = {
  style: 'normal',
  noiseDb: -35,
  minSilence: 0.5,
  padding: 0.12,
}
