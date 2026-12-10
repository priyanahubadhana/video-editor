import type { SpeechPart } from './speech-part.ts'

/** Where the zoom centres, as a share of the picture: x 0 = left edge, y 0 = top edge. */
export interface Focus { readonly x: number; readonly y: number }

/** A stretch of the output with one zoom (1 = none). Times are output seconds. */
export interface ZoomSegment { readonly start: number; readonly end: number; readonly from: number; readonly to: number }

export interface ZoomSettings { readonly strength: number; readonly focus: Focus }

/** What the zoom step saves in `<name>.zoom.json`, and what the renderer needs: no choices are left to it. */
export interface ZoomPlan extends ZoomSettings { readonly segments: readonly ZoomSegment[] }

/** A part shorter than this (seconds) keeps the zoom of the part before it, so quick parts do not flicker. */
const MIN_PART_SECONDS = 1

/** Turns the cut list's speech parts into a zoom plan: each join flips between no zoom and the strength. Pure. */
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
  return { ...settings, segments }
}

/** How far each cut style zooms in at a join (1.12 = 12% closer), by style id. */
export const ZOOM_STRENGTHS: ReadonlyMap<string, number> = new Map([['calm', 1.06], ['normal', 1.12], ['punchy', 1.18]])
