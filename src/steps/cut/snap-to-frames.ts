import { mergeTouching, type SpeechPart } from '../../domain/speech-part.ts'

/**
 * Moves every speech part edge to the nearest frame boundary so cuts land on exact frames,
 * never past the clip end, and merges parts that touch after snapping. Pure.
 */
export function snapToFrames(parts: readonly SpeechPart[], { fps, clipSeconds }: { readonly fps: number; readonly clipSeconds: number }): SpeechPart[] {
  const snap = (seconds: number): number => Math.round(seconds * fps) / fps
  const snapped = parts.map((part) => ({ start: snap(part.start), end: Math.min(snap(part.end), clipSeconds) }))
  return mergeTouching(snapped.filter((part) => part.end > part.start))
}
