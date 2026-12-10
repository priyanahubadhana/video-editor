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

/** The three named styles. Numbers are first guesses, to be tuned on real footage. */
export const CUT_STYLES: Record<CutStyleName, CutSettings> = {
  calm: { style: 'calm', noiseDb: -35, minSilence: 0.75, padding: 0.2 },
  normal: NORMAL_SETTINGS,
  punchy: { style: 'punchy', noiseDb: -35, minSilence: 0.3, padding: 0.06 },
}

export function isCutStyleName(value: string): value is CutStyleName {
  return Object.hasOwn(CUT_STYLES, value)
}
