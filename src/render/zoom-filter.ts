import type { ZoomPlan } from '../domain/zoom-plan.ts'
import { frameAt } from './join-frames.ts'
import type { VideoSize } from '../domain/video-size.ts'

/** A zoom step is one pixel of the scaled picture; this many rows tall is the least a picture needs for that step to stay under 0.1% (1 / (1080 * 1.0) = 0.093%). */
const FINE_ENOUGH_ROWS = 1080

/** How many times larger than the output the picture is scaled before the crop (and scaled back after), so the zoom steps in finer sizes: 1 from 1080 p up, 2 below (at most 2, so a small picture does not cost the time of a big one; under 540 p the steps are a little over 0.1%). */
const supersampleFor = (height: number): number => Math.min(2, Math.max(1, Math.ceil(FINE_ENOUGH_ROWS / height)))

/**
 * The ffmpeg filter text for a zoom plan, as a graph: the plain picture, with the zoomed copy laid over it on the zoomed frames. The zoomed copy: scale the picture up (lanczos), then crop the original size (times supersample) back out around the focus point and scale that down to the original size.
 * Why scale then crop, not crop then scale: ffmpeg's crop reads its width and height once, but scale can re-read them on every frame (eval=frame),
 * so one pass can zoom by a different amount on different frames, with no extra branch per part in the graph.
 * Switches happen on frame numbers rounded from the plan's output seconds, the way the cut renderer rounds its part lengths, so zooms land on the cut's own join frames.
 * The crop starts at focus x (or y) times the room the zoom adds: the focus point stays on the same screen pixel at a punch-in (the eyes do not jump), and for any focus in 0..1 the window stays inside the scaled picture.
 */
export function zoomFilter(plan: ZoomPlan, { size, fps }: { readonly size: VideoSize; readonly fps: number }): string {
  const supersample = supersampleFor(size.height)
  const back = supersample === 1 ? '' : `,scale=${size.width}:${size.height}:flags=lanczos`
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
  // The zoom steps by whole pixels of the scaled picture, so a picture under 1080 rows is scaled `supersample` times larger than the output to keep each step under 0.1%; odd sizes are fine.
  const scaledWidth = `round(${size.width * supersample}*${zoom})`
  const scaledHeight = `round(${size.height * supersample}*${zoom})`
  // the crop starts focus-share of the way along the spare room, so the focus point stays where it was on screen, and the window never leaves the picture
  const cropX = `${plan.focus.x}*(${scaledWidth}-${size.width * supersample})`
  const cropY = `${plan.focus.y}*(${scaledHeight}-${size.height * supersample})`
  const zoomChain = `scale=w='${scaledWidth}':h='${scaledHeight}':eval=frame:flags=lanczos,crop=${size.width * supersample}:${size.height * supersample}:exact=1:x='${cropX}':y='${cropY}'${back},setsar=1`
  // frames outside every zoomed stretch come straight from the input, so they are not resized twice for nothing
  const zoomedFrames = zoomed.map((segment) => `between(n,${frame(segment.start)},${frame(segment.end) - 1})`).join('+') || '0'
  return `split[plain][big];[big]${zoomChain}[zoomed];[plain][zoomed]overlay=enable='${zoomedFrames}'`
}
