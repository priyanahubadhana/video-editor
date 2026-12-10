import { spawnSync } from 'node:child_process'
import { zoomFilter } from '../render/zoom-filter.ts'
import type { ZoomPlan } from '../domain/zoom-plan.ts'
import type { VideoSize } from '../domain/video-size.ts'

/**
 * The size ffmpeg really scales each frame to under a zoom plan's filter, in frame order, read with showinfo from a blank clip of `size` at `fps`.
 * It runs the filter's first scale, up to its first crop, so it sees the scaled picture the crop then cuts from, which is where the zoom's steps come from.
 */
export function scaledSizes(plan: ZoomPlan, size: VideoSize, fps: number, seconds: number): VideoSize[] {
  const filter = zoomFilter(plan, { size, fps })
  const scaleOnly = filter.slice(filter.indexOf('scale='), filter.indexOf(',crop='))
  const { stderr } = spawnSync('ffmpeg', [
    '-hide_banner', '-nostats', '-f', 'lavfi', '-i', `color=black:size=${size.width}x${size.height}:rate=${fps}:duration=${seconds}`,
    '-vf', `${scaleOnly},showinfo`, '-f', 'null', '-',
  ], { encoding: 'utf8', maxBuffer: 1 << 28 })
  return [...stderr.matchAll(/ s:(\d+)x(\d+) /g)].map((match) => ({ width: Number(match[1]), height: Number(match[2]) }))
}
