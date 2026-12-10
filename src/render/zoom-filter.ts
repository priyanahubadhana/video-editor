import type { ZoomPlan } from '../domain/zoom-plan.ts'
import { frameAt } from './join-frames.ts'
import type { VideoSize } from '../domain/video-size.ts'

/**
 * The ffmpeg filter text for a zoom plan, as one chain: scale the picture up (lanczos), then crop the original size back out around the focus point.
 * Why scale then crop, not crop then scale: ffmpeg's crop reads its width and height once, but scale can re-read them on every frame (eval=frame),
 * so one pass can zoom by a different amount on different frames, with no extra branch per part in the graph.
 * Switches happen on frame numbers rounded from the plan's output seconds, the way the cut renderer rounds its part lengths, so zooms land on the cut's own join frames.
 * The crop starts at focus x (or y) times the room the zoom adds: the focus point stays on the same screen pixel at a punch-in (the eyes do not jump), and for any focus in 0..1 the window stays inside the scaled picture.
 */
export function zoomFilter(plan: ZoomPlan, { size, fps }: { readonly size: VideoSize; readonly fps: number }): string {
  const frame = (seconds: number): number => frameAt(seconds, fps)
  const zoomed = plan.segments.filter((segment) => segment.from > 1 || segment.to > 1)
  // each zoomed stretch adds its extra zoom on its frames; a push eases (smoothstep) from its first extra to its last across its frames; no stretch, no extra: 1 + 0
  const extra = zoomed.map((segment) => {
    const first = frame(segment.start)
    const last = frame(segment.end) - 1
    const held = segment.to === segment.from
    const progress = `(n-${first})/${Math.max(1, last - first)}`
    const eased = `(${progress})*(${progress})*(3-2*(${progress}))`
    return `${held ? `${segment.from - 1}` : `(${segment.from - 1}+${segment.to - segment.from}*(${eased}))`}*between(n,${first},${last})`
  }).join('+') || '0'
  const zoom = `(1+${extra})`
  // even sizes, never under the original (the crop needs the room, and yuv420p wants even sides)
  const scaledWidth = `(2*ceil(${size.width}*${zoom}/2))`
  const scaledHeight = `(2*ceil(${size.height}*${zoom}/2))`
  // the crop starts focus-share of the way along the spare room, so the focus point stays where it was on screen, and the window never leaves the picture
  const cropX = `${plan.focus.x}*(${scaledWidth}-${size.width})`
  const cropY = `${plan.focus.y}*(${scaledHeight}-${size.height})`
  return `scale=w='${scaledWidth}':h='${scaledHeight}':eval=frame:flags=lanczos,crop=${size.width}:${size.height}:x='${cropX}':y='${cropY}'`
}
