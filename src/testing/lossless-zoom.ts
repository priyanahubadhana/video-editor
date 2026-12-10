import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { VideoSize } from '../domain/video-size.ts'
import type { ZoomPlan } from '../domain/zoom-plan.ts'
import { zoomFilter } from '../render/zoom-filter.ts'

/**
 * Runs the zoom filter over `clip` and saves the picture exactly as the filter made it (lossless, 4:2:0), as `<name>` in `dir`.
 * The real render re-encodes at crf 18, whose noise is as big as the sub-pixel moves a test wants to measure; this is the picture before that.
 */
export function renderZoomLossless(dir: string, clip: string, name: string, plan: ZoomPlan, size: VideoSize, fps: number): string {
  const script = join(dir, `${name}.filter`)
  const output = join(dir, name)
  writeFileSync(script, zoomFilter(plan, { size, fps }))
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', clip, '-filter_script:v', script, '-an', '-c:v', 'utvideo', '-pix_fmt', 'yuv420p', output])
  return output
}

/** A hash of every decoded frame of `path`, in order: two frames with the same hash are the same picture. */
export function frameHashes(path: string): string[] {
  const text = execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-an', '-f', 'framemd5', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  return text.split('\n').filter((line) => line !== '' && !line.startsWith('#')).map((line) => line.split(',').at(-1)?.trim() ?? '')
}
