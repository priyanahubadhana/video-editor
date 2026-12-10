/** The numbers that decide what counts as a pause and how much to keep around speech. `style` is the id of the style they came from. */
export interface CutSettings {
  readonly style: string
  readonly noiseDb: number
  /** Minimum silence length, seconds. */
  readonly minSilence: number
  /** Kept before and after each speech part, seconds. */
  readonly padding: number
}

/** The three built-in styles. Numbers are first guesses, to be tuned on real footage. */
export const CALM_SETTINGS: CutSettings = { style: 'calm', noiseDb: -35, minSilence: 0.75, padding: 0.2 }
export const NORMAL_SETTINGS: CutSettings = { style: 'normal', noiseDb: -35, minSilence: 0.5, padding: 0.12 }
export const PUNCHY_SETTINGS: CutSettings = { style: 'punchy', noiseDb: -35, minSilence: 0.3, padding: 0.06 }

/** Styles by id: data, so a new style is a new entry (the built-ins are only the defaults). */
export const CUT_STYLES: ReadonlyMap<string, CutSettings> = new Map(
  [CALM_SETTINGS, NORMAL_SETTINGS, PUNCHY_SETTINGS].map((settings) => [settings.style, settings]),
)
