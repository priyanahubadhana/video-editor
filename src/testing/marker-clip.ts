import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import type { VideoSize } from '../domain/video-size.ts'

/** Where a marker's brightness or colour sits in a frame, in pixels (sub-pixel: the weighted middle of the marker). */
export interface Spot { readonly x: number; readonly y: number }

/** What one frame of a marker clip shows: where the two squares' brightness sits, and where the left one's colour sits. */
export interface MarkerFrame { readonly left: Spot; readonly right: Spot; readonly leftColour: Spot }

/** A square a quarter of the picture high, its middle at 25% across (red) and 75% across (blue), 40% down: the default zoom focus, so it keeps its height while zooming. */
const squares = ({ width, height }: VideoSize): string => {
  const side = Math.round(height / 4)
  const top = Math.round(height * 0.4 - side / 2)
  const box = (centre: number, colour: string): string => `drawbox=x=${Math.round(width * centre - side / 2)}:y=${top}:w=${side}:h=${side}:color=${colour}:t=fill`
  return `${box(0.25, 'red')},${box(0.75, 'blue')}`
}

/** Writes a 25 fps clip (with a tone) of a red and a blue square on grey with soft edges (like a real picture's, and the way 4:2:0 colour stays measurable to a fraction of a pixel), at `size`, and returns its path. Lets a test measure sub-pixel zoom and colour position. */
export function makeMarkerClip(dir: string, name: string, seconds: number, size: VideoSize): string {
  const path = join(dir, name)
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'lavfi', '-t', String(seconds), '-i', `color=gray:size=${size.width}x${size.height}:rate=25,${squares(size)},gblur=sigma=${size.height / 180}`,
    '-f', 'lavfi', '-t', String(seconds), '-i', 'sine=frequency=440:sample_rate=48000',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p', '-c:a', 'aac', path,
  ])
  return path
}

/** The windows (as ffmpeg crop text) where each square can be at any zoom up to 1.4 about the focus. */
const windowOf = ({ width, height }: VideoSize, from: number, to: number): { x: number; y: number; w: number; h: number } => ({
  x: Math.round(width * from), y: Math.round(height * 0.1), w: Math.round(width * (to - from)), h: Math.round(height * 0.6),
})

/**
 * The weighted middle of the marker in a window, in two passes: the pixels clearly different from the window's corner find the marker,
 * then every pixel within a margin of it (wide enough that the soft edge's tail is all inside, or the tail flickering in and out would move the middle) counts by how different it is, so soft edges move the middle smoothly instead of a threshold flipping on and off.
 */
function middle(plane: Buffer, offset: number, w: number, h: number, origin: Spot, margin: number): Spot {
  const base = plane[offset] ?? 0
  const weightAt = (x: number, y: number): number => Math.abs((plane[offset + y * w + x] ?? 0) - base)
  let left = w, right = -1, top = h, bottom = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (weightAt(x, y) <= 20) continue
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
    }
  }
  let sum = 0, sx = 0, sy = 0
  for (let y = Math.max(0, top - margin); y <= Math.min(h - 1, bottom + margin); y++) {
    for (let x = Math.max(0, left - margin); x <= Math.min(w - 1, right + margin); x++) {
      const weight = weightAt(x, y)
      sum += weight; sx += weight * (x + 0.5); sy += weight * (y + 0.5)
    }
  }
  return { x: origin.x + sx / sum, y: origin.y + sy / sum }
}

/** A spot found in the half-size colour plane, in full-size pixels. */
const doubled = ({ x, y }: Spot): Spot => ({ x: x * 2, y: y * 2 })

/** Decodes `path` (every frame, 4:4:4) and finds both squares' brightness and the left one's colour (the V plane) in each frame. */
export function trackMarkers(path: string, size: VideoSize): MarkerFrame[] {
  const left = windowOf(size, 0.05, 0.35)
  const right = windowOf(size, 0.65, 0.95)
  const decode = (filter: string): Buffer => execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-vf', filter, '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'], { maxBuffer: 1 << 30 })
  const crop = (w: { x: number; y: number; w: number; h: number }): string => `crop=${w.w}:${w.h}:${w.x}:${w.y}`
  const luma = decode(`format=gray,split[a][b];[a]${crop(left)}[l];[b]${crop(right)}[r];[l][r]vstack`)
  // the colour is read from the picture's own colour plane (half size), not blown up to full size first: blowing up adds its own sub-pixel wobble
  const half = { x: left.x / 2, y: left.y / 2, w: left.w / 2, h: left.h / 2 }
  const colour = decode(`format=yuv420p,extractplanes=v,${crop(half)}`)
  const frameBytes = half.w * half.h
  const margin = Math.round(size.height / 25)
  const lumaBytes = left.w * left.h
  const frames: MarkerFrame[] = []
  for (let n = 0; n * frameBytes < colour.length; n++) {
    frames.push({
      left: middle(luma, n * 2 * lumaBytes, left.w, left.h, left, margin),
      right: middle(luma, (n * 2 + 1) * lumaBytes, right.w, right.h, right, margin),
      leftColour: doubled(middle(colour, n * frameBytes, half.w, half.h, half, Math.round(margin / 2))),
    })
  }
  return frames
}
