import type { Silence } from './speech-part.ts'

/** A little slack so a cut exactly one frame away still counts after float rounding. */
const SLACK = 1e-6

/** The pauses kept at cuts: each silence a shot change falls in (or within a frame of), leaving out the quiet at the very start and end. Pure; seconds. */
export function pausesAtCuts(silences: readonly Silence[], cuts: readonly number[], clip: { readonly seconds: number; readonly fps: number }): number[] {
  const frame = 1 / clip.fps + SLACK
  const between = silences.filter((silence) => silence.start > 0 && silence.end < clip.seconds - frame)
  return between
    .filter((silence) => cuts.some((cut) => cut >= silence.start - frame && cut <= silence.end + frame))
    .map((silence) => silence.end - silence.start)
}
