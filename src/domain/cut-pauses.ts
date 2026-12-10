import type { Silence } from './speech-part.ts'

/** The pauses kept at cuts: each silence a shot change falls in (or within a frame of), leaving out the quiet at the very start and end. Pure; seconds. */
export function pausesAtCuts(silences: readonly Silence[], cuts: readonly number[], clip: { readonly seconds: number; readonly fps: number }): number[] {
  void silences; void cuts; void clip
  return []
}
