import type { ZoomPlan } from '../domain/zoom-plan.ts'
import { frameAt } from './join-frames.ts'

/**
 * The ffmpeg filter text for a zoom plan, as a graph: the plain picture, with the zoomed copy laid over it on the zoomed frames.
 * The zoomed copy comes from ffmpeg's `perspective` filter: it maps a window of the picture (given by its corners, in fractions of a pixel) onto the whole frame with cubic interpolation.
 * Why not scale then crop: scale and crop work in whole pixels, so the zoom moved in steps (a frame or three still, then a jump) and an odd size moved the colour layer against the brightness. A window with fractional corners moves a little on every frame.
 * The expressions are read on every frame (eval=frame), so one pass can zoom by a different amount on different frames, with no extra branch per part in the graph.
 * Switches happen on frame numbers rounded from the plan's output seconds, the way the cut renderer rounds its part lengths, so zooms land on the cut's own join frames.
 * The window starts at focus x (or y) times the room the zoom adds: the focus point stays on the same screen pixel at a punch-in (the eyes do not jump), and for any focus in 0..1 the window stays inside the picture.
 */
export function zoomFilter(plan: ZoomPlan, fps: number): string {
  const frame = (seconds: number): number => frameAt(seconds, fps)
  const zoomed = plan.segments.filter((segment) => segment.from > 1 || segment.to > 1)
  // perspective counts frames from 1 in `in` (frame 0 is 1), so `in-1` is the frame number the plan uses
  // each zoomed stretch adds its extra zoom on its frames; a push eases (smoothstep) from its first extra to its last across its frames; no stretch, no extra: 1 + 0
  const extra = zoomed.map((segment) => {
    const first = frame(segment.start)
    const last = frame(segment.end) - 1
    const held = segment.to === segment.from
    const progress = `(in-1-${first})/${Math.max(1, last - first)}`
    const eased = `(${progress})*(${progress})*(3-2*(${progress}))`
    return `${held ? `${segment.from - 1}` : `(${segment.from - 1}+${segment.to - segment.from}*(${eased}))`}*between(in-1,${first},${last})`
  }).join('+') || '0'
  // each corner expression first stores the zoom in variable 0 (the expressions share nothing), then reads it back
  const at = (expression: string): string => `'st(0,1+${extra});${expression}'`
  // the window starts focus-share of the way along the room the zoom adds (width times 1 - 1/zoom, in picture pixels), so the focus point stays where it was on screen and the window never leaves the picture
  const left = `${plan.focus.x}*W*(1-1/ld(0))`
  const top = `${plan.focus.y}*H*(1-1/ld(0))`
  const corners = [`x0=${at(left)}`, `y0=${at(top)}`, `x1=${at(`${left}+W/ld(0)`)}`, `y1=${at(top)}`, `x2=${at(left)}`, `y2=${at(`${top}+H/ld(0)`)}`, `x3=${at(`${left}+W/ld(0)`)}`, `y3=${at(`${top}+H/ld(0)`)}`]
  const zoomChain = `perspective=${corners.join(':')}:interpolation=cubic:eval=frame,setsar=1`
  // frames outside every zoomed stretch come straight from the input, so they are not resampled for nothing
  const zoomedFrames = zoomed.map((segment) => `between(n,${frame(segment.start)},${frame(segment.end) - 1})`).join('+') || '0'
  return `split[plain][big];[big]${zoomChain}[zoomed];[plain][zoomed]overlay=enable='${zoomedFrames}'`
}
