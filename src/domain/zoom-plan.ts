import type { SpeechPart } from './speech-part.ts'

/** Where the zoom centres, as a share of the picture: x 0 = left edge, y 0 = top edge. */
export interface Focus { readonly x: number; readonly y: number }

/** A stretch of the output that goes from one zoom to another (1 = none; equal means held, `to` above `from` means a smoothstep-eased push). Times are output seconds. */
export interface ZoomSegment { readonly start: number; readonly end: number; readonly from: number; readonly to: number }

export interface ZoomSettings { readonly strength: number; readonly focus: Focus }

/** What the zoom step saves in `<name>.zoom.json`, and what the renderer needs: no choices are left to it. */
export interface ZoomPlan extends ZoomSettings { readonly segments: readonly ZoomSegment[] }

/** A part shorter than this (seconds) keeps the zoom of the part before it, so quick parts do not flicker. */
const MIN_PART_SECONDS = 1

/** A part longer than this (seconds) pushes in slowly across its length. */
const PUSH_AFTER_SECONDS = 6
/** How much closer a slow push ends than it began (1.03 = 3% closer, on top of the part's own zoom). */
const PUSH_FACTOR = 1.03

/** Turns the cut list's speech parts into a zoom plan: each join flips between no zoom and the strength, and a stretch over 6 s pushes in 3% (`to` above `from`, eased by the renderer); strength 1 plans no zoom at all. Pure. */
export function planZoom(parts: readonly SpeechPart[], settings: ZoomSettings): ZoomPlan {
  const segments: ZoomSegment[] = []
  let planned = 0
  for (const part of parts) {
    const start = planned
    // the same running sum the renderer uses, so a join is the same number here and there
    planned += part.end - part.start
    const last = segments[segments.length - 1]
    const flipped = last?.to === 1 ? settings.strength : 1
    const zoom = last === undefined || planned - start < MIN_PART_SECONDS ? (last?.to ?? 1) : flipped
    if (last !== undefined && last.to === zoom) segments[segments.length - 1] = { ...last, end: planned }
    else segments.push({ start, end: planned, from: zoom, to: zoom })
  }
  // strength 1 means no zoom at all, so no push either
  const pushed = segments.map((segment) => (settings.strength > 1 && segment.end - segment.start > PUSH_AFTER_SECONDS ? { ...segment, to: segment.from * PUSH_FACTOR } : segment))
  return { ...settings, segments: pushed }
}

/** How far each cut style zooms in at a join (1.12 = 12% closer), by style id. */
export const ZOOM_STRENGTHS: ReadonlyMap<string, number> = new Map([['calm', 1.06], ['normal', 1.12], ['punchy', 1.18]])
