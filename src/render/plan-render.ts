import type { SpeechPart } from '../domain/speech-part.ts'

/** One speech part as the renderer cuts it: where it sits in the raw clip and how long its audio fades at each edge (0 = no fade). */
export interface RenderSegment {
  readonly start: number
  readonly end: number
  readonly fadeInSeconds: number
  readonly fadeOutSeconds: number
}

/** Everything the ffmpeg adapter needs to make the output: no choices are left to it. */
export interface RenderPlan {
  readonly fps: number
  readonly segments: readonly RenderSegment[]
}

/** Length in seconds of the audio fade at each join. */
export const JOIN_FADE_SECONDS = 0.01

/** Turns the speech parts into a render plan. Pure. Joins fade; the very first and last edges of the output do not. */
export function planRender(parts: readonly SpeechPart[], options: { readonly fps: number }): RenderPlan {
  return {
    fps: options.fps,
    segments: parts.map((part, i) => ({
      start: part.start,
      end: part.end,
      fadeInSeconds: i > 0 ? JOIN_FADE_SECONDS : 0,
      fadeOutSeconds: i < parts.length - 1 ? JOIN_FADE_SECONDS : 0,
    })),
  }
}
