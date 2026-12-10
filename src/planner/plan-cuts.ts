import type { CutSettings } from '../settings.ts'

export interface Silence { readonly start: number; readonly end: number }
export interface SpeechPart { readonly start: number; readonly end: number }

/** Turns silences into the speech parts to keep (seconds of the raw clip). Pure. */
export function planCuts(clipSeconds: number, silences: readonly Silence[], settings: CutSettings): SpeechPart[] {
  const parts: SpeechPart[] = []
  let speechStart = 0
  for (const silence of silences) {
    if (silence.start > speechStart) parts.push({ start: speechStart, end: silence.start })
    speechStart = silence.end
  }
  if (speechStart < clipSeconds) parts.push({ start: speechStart, end: clipSeconds })
  return parts.map((part) => ({
    start: part.start === 0 ? 0 : round(part.start - settings.padding),
    end: part.end === clipSeconds ? clipSeconds : round(part.end + settings.padding),
  }))
}

function round(seconds: number): number {
  return Math.round(seconds * 1e6) / 1e6
}
