export type CutStyleName = 'calm' | 'normal' | 'punchy'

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

// Stub: styles not tuned yet.
export const CUT_STYLES: Record<CutStyleName, CutSettings> = {
  calm: NORMAL_SETTINGS,
  normal: NORMAL_SETTINGS,
  punchy: NORMAL_SETTINGS,
}
