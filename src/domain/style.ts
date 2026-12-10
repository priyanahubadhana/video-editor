import { DEFAULT_CAPTION_LOOK, type CaptionLook } from './caption-style.ts'
import { CHANNEL_TERMS } from './vocabulary.ts'

/** The numbers that decide what counts as a pause and how much to keep around speech. */
export interface CutNumbers {
  /** Loudness under which audio counts as silent, dB. */
  readonly noiseDb: number
  /** Minimum silence length, seconds. */
  readonly minSilence: number
  /** Kept before and after each speech part, seconds. */
  readonly padding: number
}

/**
 * One look-and-feel for a whole edit, chosen once with --style: how hard to cut, how far to zoom, how captions look, and the channel's own words.
 * calm, normal and punchy are built in; a preset file holds the same fields as JSON (see parseStyle).
 */
export interface Style {
  readonly id: string
  readonly cut: CutNumbers
  /** How far a punch-in zooms at a join (1.12 = 12% closer). */
  readonly zoom: { readonly strength: number }
  readonly caption: CaptionLook
  /** The channel's own words: told to Whisper and kept on one caption line when they fit. */
  readonly terms: readonly string[]
}

/** The three built-in styles. Cut numbers are first guesses, to be tuned on real footage; they share one caption look and the channel's words. */
export const CALM_STYLE: Style = { id: 'calm', cut: { noiseDb: -35, minSilence: 0.75, padding: 0.2 }, zoom: { strength: 1.06 }, caption: DEFAULT_CAPTION_LOOK, terms: CHANNEL_TERMS }
export const NORMAL_STYLE: Style = { id: 'normal', cut: { noiseDb: -35, minSilence: 0.5, padding: 0.12 }, zoom: { strength: 1.12 }, caption: DEFAULT_CAPTION_LOOK, terms: CHANNEL_TERMS }
export const PUNCHY_STYLE: Style = { id: 'punchy', cut: { noiseDb: -35, minSilence: 0.3, padding: 0.06 }, zoom: { strength: 1.18 }, caption: DEFAULT_CAPTION_LOOK, terms: CHANNEL_TERMS }

/** The style used when none is named. */
export const DEFAULT_STYLE: Style = NORMAL_STYLE

/** Built-in styles by id: data, so a new style is a new entry. */
export const STYLES: ReadonlyMap<string, Style> = new Map([CALM_STYLE, NORMAL_STYLE, PUNCHY_STYLE].map((style) => [style.id, style]))
