import { spawnSync } from 'node:child_process'
import type { VideoSize } from '../domain/video-size.ts'
import type { Focus } from '../domain/zoom-plan.ts'

/**
 * The brightness SSIM (1 = identical) between frame `frame` of `zoomed` and the same frame of `source` zoomed the plain way:
 * scaled up by `zoom` with lanczos, then cropped back to `size` with the focus point kept on its pixel. `zoom` should make whole pixel sizes (the plain way cannot do fractions).
 */
export function ssimAgainstLanczosCrop(zoomed: string, source: string, frame: number, zoom: number, size: VideoSize, focus: Focus): number {
  const width = size.width * zoom, height = size.height * zoom
  const crop = `crop=${size.width}:${size.height}:${focus.x * (width - size.width)}:${focus.y * (height - size.height)}`
  const only = `select=eq(n\\,${frame})`
  const { stderr } = spawnSync('ffmpeg', [
    '-hide_banner', '-i', zoomed, '-i', source, '-filter_complex',
    `[0:v]${only},format=gray[a];[1:v]${only},scale=${width}:${height}:flags=lanczos,${crop},format=gray[b];[a][b]ssim`,
    '-f', 'null', '-',
  ], { encoding: 'utf8', maxBuffer: 1 << 26 })
  return Number(/All:([0-9.]+)/.exec(stderr)?.[1])
}
