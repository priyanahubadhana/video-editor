import type { CutSettings } from '../settings.ts'

export interface Silence { readonly start: number; readonly end: number }
export interface SpeechPart { readonly start: number; readonly end: number }

/** Turns silences into the speech parts to keep (seconds of the raw clip). Pure. */
export function planCuts(clipSeconds: number, silences: readonly Silence[], settings: CutSettings): SpeechPart[] {
  void silences
  void settings
  return [{ start: 0, end: clipSeconds }]
}
