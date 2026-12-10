import type { CutSettings } from '../settings.ts'

/** Bumps and clicks shorter than this are not speech. */
const MIN_SPEECH_SECONDS = 0.15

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
  const padded = parts.filter((part) => part.end - part.start >= MIN_SPEECH_SECONDS).map((part) => ({
    start: Math.max(0, round(part.start - settings.padding)),
    end: Math.min(clipSeconds, round(part.end + settings.padding)),
  }))
  return mergeTouching(padded)
}

function mergeTouching(parts: readonly SpeechPart[]): SpeechPart[] {
  const merged: SpeechPart[] = []
  for (const part of parts) {
    const last = merged[merged.length - 1]
    if (last !== undefined && part.start <= last.end) {
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, part.end) }
    } else {
      merged.push(part)
    }
  }
  return merged
}

function round(seconds: number): number {
  return Math.round(seconds * 1e6) / 1e6
}
