import { realFfmpeg } from '../adapters/ffmpeg.ts'
import type { ZoomPlan } from '../domain/zoom-plan.ts'
import { zoomFilter } from '../render/zoom-filter.ts'

/** Renders a zoom plan onto `clip` with real ffmpeg, the way the zoom stage does: the zoom filter at the clip's own frame rate, through reencode. */
export async function renderZoom(clip: string, plan: ZoomPlan, output: string): Promise<void> {
  await realFfmpeg.reencode(clip, [zoomFilter(plan, realFfmpeg.probe(clip).fps)], output)
}
