import { clamp, round } from '../stats.ts'
import { CUT_LIMITS, STYLES, type CutNumbers, type Style } from '../style.ts'

/** The cut numbers learned from a typical kept pause, and whether either had to be clamped to what a preset may hold. */
export interface LearnedCut { readonly minSilence: number; readonly padding: number; readonly clamped: boolean }

/** The cut numbers for a typical kept pause: half of it as padding, the shortest cut pause from the built-ins; both kept inside what a preset may hold (`clamped` when either had to be). */
export function learnedCut(pause: number): LearnedCut {
  const wanted = { minSilence: round(minSilenceFor(pause / 2)), padding: round(pause / 2) }
  const padding = clamp(wanted.padding, CUT_LIMITS.padding.min, CUT_LIMITS.padding.max)
  // above the limit's floor by one hundredth: the smallest step a preset shows
  const minSilence = clamp(wanted.minSilence, CUT_LIMITS.minSilence.above + 0.01, CUT_LIMITS.minSilence.max)
  return { minSilence, padding, clamped: minSilence !== wanted.minSilence || padding !== wanted.padding }
}

/** The built-ins' cut numbers, by padding. */
const BUILT_IN_CUTS: readonly CutNumbers[] = [...STYLES.values()].map((style) => style.cut).sort((a, b) => a.padding - b.padding)

/**
 * The shortest pause to cut, for a padding. A finished video never shows the pauses that were cut, so this follows the built-in styles:
 * on the straight line between the two built-ins whose paddings lie either side, and past the end ones at the end one's ratio.
 */
function minSilenceFor(padding: number): number {
  const first = BUILT_IN_CUTS[0]
  const last = BUILT_IN_CUTS[BUILT_IN_CUTS.length - 1]
  if (first === undefined || last === undefined) throw new Error('There are no built-in styles')
  if (padding <= first.padding) return padding * (first.minSilence / first.padding)
  if (padding >= last.padding) return padding * (last.minSilence / last.padding)
  const above = BUILT_IN_CUTS.findIndex((cut) => cut.padding >= padding)
  const low = BUILT_IN_CUTS[above - 1] ?? first
  const high = BUILT_IN_CUTS[above] ?? last
  return low.minSilence + ((padding - low.padding) / (high.padding - low.padding)) * (high.minSilence - low.minSilence)
}

/** The built-in style whose padding is nearest, by ratio (0.08 is nearer 0.06 than 0.12). */
export function closestInPace(padding: number): Style {
  const distance = (style: Style): number => Math.abs(Math.log(padding / style.cut.padding))
  return [...STYLES.values()].reduce((best, style) => (distance(style) < distance(best) ? style : best))
}
