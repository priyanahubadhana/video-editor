import type { SpeechPart } from './speech-part.ts'

/** Where the zoom centres, as a share of the picture: x 0 = left edge, y 0 = top edge. */
export interface Focus { readonly x: number; readonly y: number }

/** A stretch of the output with one zoom (1 = none). Times are output seconds. */
export interface ZoomSegment { readonly start: number; readonly end: number; readonly from: number; readonly to: number }

export interface ZoomSettings { readonly strength: number; readonly focus: Focus }

/** What the zoom step saves in `<name>.zoom.json`, and what the renderer needs: no choices are left to it. */
export interface ZoomPlan extends ZoomSettings { readonly segments: readonly ZoomSegment[] }

/** Turns the cut list's speech parts into a zoom plan. Pure. */
export function planZoom(parts: readonly SpeechPart[], settings: ZoomSettings): ZoomPlan {
  const segments: ZoomSegment[] = []
  let planned = 0
  parts.forEach((part, i) => {
    const start = planned
    // the same running sum the renderer uses, so a join is the same number here and there
    planned += part.end - part.start
    const zoom = i % 2 === 0 ? 1 : settings.strength
    segments.push({ start, end: planned, from: zoom, to: zoom })
  })
  return { ...settings, segments }
}
