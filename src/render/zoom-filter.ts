import type { ZoomPlan } from '../domain/zoom-plan.ts'
import type { VideoSize } from '../domain/video-size.ts'

/**
 * The ffmpeg filter text for a zoom plan, as one chain: scale the picture up (lanczos), then crop the original size back out around the focus point.
 * Why scale then crop, not crop then scale: ffmpeg's crop reads its width and height once, but scale can re-read them on every frame (eval=frame),
 * so one pass can zoom by a different amount on different frames, with no extra branch per part in the graph.
 * Switches happen on frame numbers rounded from the plan's output seconds, the way the cut renderer rounds its part lengths, so zooms land on the cut's own join frames.
 * The crop window is clamped inside the scaled picture, so the focus point can sit anywhere in 0..1 and the crop never leaves the frame.
 */
export function zoomFilter(plan: ZoomPlan, { size, fps }: { readonly size: VideoSize; readonly fps: number }): string {
  const frame = (seconds: number): number => Math.round(seconds * fps)
  const zoomed = plan.segments.filter((segment) => segment.from > 1)
  // each zoomed stretch adds its extra zoom on its frames; no stretch, no extra: 1 + 0
  const extra = zoomed.map((segment) => `${segment.from - 1}*between(n,${frame(segment.start)},${frame(segment.end) - 1})`).join('+') || '0'
  const zoom = `(1+${extra})`
  // even sizes, never under the original (the crop needs the room, and yuv420p wants even sides)
  const scaledWidth = `(2*ceil(${size.width}*${zoom}/2))`
  const scaledHeight = `(2*ceil(${size.height}*${zoom}/2))`
  const cropX = `max(0,min(${scaledWidth}-${size.width},${scaledWidth}*${plan.focus.x}-${size.width / 2}))`
  const cropY = `max(0,min(${scaledHeight}-${size.height},${scaledHeight}*${plan.focus.y}-${size.height / 2}))`
  return `scale=w='${scaledWidth}':h='${scaledHeight}':eval=frame:flags=lanczos,crop=${size.width}:${size.height}:x='${cropX}':y='${cropY}'`
}
