/** A stretch of the raw clip, start and end in seconds. */
export interface TimeSpan { readonly start: number; readonly end: number }

/** A stretch of the raw clip to keep. */
export type SpeechPart = TimeSpan

/** A stretch where the audio stays below the noise floor. */
export type Silence = TimeSpan

/** Joins parts (in order) that overlap or touch into one. Pure. */
export function mergeTouching(parts: readonly SpeechPart[]): SpeechPart[] {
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
