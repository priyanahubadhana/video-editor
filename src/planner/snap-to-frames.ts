import type { SpeechPart } from './plan-cuts.ts'

/** Moves every speech part edge to the nearest frame boundary so cuts land on exact frames. Pure. */
export function snapToFrames(parts: readonly SpeechPart[], fps: number): SpeechPart[] {
  const snap = (seconds: number): number => Math.round(seconds * fps) / fps
  return parts
    .map((part) => ({ start: snap(part.start), end: snap(part.end) }))
    .filter((part) => part.end > part.start)
}
