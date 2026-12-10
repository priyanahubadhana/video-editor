import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

/** Size in pixels of the white box in a box clip's frames (before any zoom). */
export const BOX_SIZE = 20
const WIDTH = 320
const HEIGHT = 180

/** Where the box's top-left corner is unless a clip asks for another place. */
export interface BoxAt { readonly x: number; readonly y: number }

/** The lavfi source of a box clip's picture: 320x180 at 25 fps, the box's top-left corner at `at`. */
export const boxSource = ({ x, y }: BoxAt): string => `color=black:size=${WIDTH}x${HEIGHT}:rate=25,drawbox=x=${x}:y=${y}:w=${BOX_SIZE}:h=${BOX_SIZE}:color=white:t=fill`

/** The lavfi source of the box clip's picture with the box at (40, 20). */
export const BOX_SOURCE = boxSource({ x: 40, y: 20 })

/**
 * Writes a 25 fps clip of a white 20 px box on black, with a tone, and returns its path.
 * The box is the same in every frame, so how wide it looks in a frame of a later render says how far that frame is zoomed.
 */
export function makeBoxClip(dir: string, name: string, seconds: number, at?: BoxAt): string {
  const path = join(dir, name)
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'lavfi', '-t', String(seconds), '-i', at === undefined ? BOX_SOURCE : boxSource(at),
    '-f', 'lavfi', '-t', String(seconds), '-i', 'sine=frequency=440:sample_rate=48000',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', path,
  ])
  return path
}

/** Where the white box sits in one decoded frame. */
export interface BoxPlace { readonly left: number; readonly top: number; readonly width: number }

/** The box's place in every frame of the video, in order. */
export function boxPlaces(path: string): BoxPlace[] {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'], { maxBuffer: 1 << 28 })
  const frameBytes = WIDTH * HEIGHT
  const places: BoxPlace[] = []
  for (let frame = 0; frame * frameBytes < raw.length; frame++) {
    let left = WIDTH, right = -1, top = HEIGHT
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if ((raw[frame * frameBytes + y * WIDTH + x] ?? 0) <= 128) continue
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y)
      }
    }
    places.push({ left, top, width: right - left + 1 })
  }
  return places
}
