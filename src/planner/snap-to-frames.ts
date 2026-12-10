import type { SpeechPart } from './plan-cuts.ts'

/**
 * Moves every speech part edge to the nearest frame boundary so cuts land on exact frames,
 * never past the clip end, and merges parts that touch after snapping. Pure.
 */
export function snapToFrames(parts: readonly SpeechPart[], fps: number, clipSeconds: number): SpeechPart[] {
  const snap = (seconds: number): number => Math.round(seconds * fps) / fps
  const merged: SpeechPart[] = []
  for (const part of parts) {
    const snapped = { start: snap(part.start), end: Math.min(snap(part.end), clipSeconds) }
    if (snapped.end <= snapped.start) continue
    const last = merged[merged.length - 1]
    if (last !== undefined && snapped.start <= last.end) {
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, snapped.end) }
    } else {
      merged.push(snapped)
    }
  }
  return merged
}
