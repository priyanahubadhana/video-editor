import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/** The public-domain portrait the face tests are built from (e2e/fixtures/README.md). */
export const PORTRAIT = resolve(import.meta.dirname, '../../e2e/fixtures/portrait.jpg')

/**
 * What one stretch of a face clip shows, on a plain 1280x720 grey: nothing; the portrait 600 px high in the middle, sharp or blurred;
 * two copies of it side by side; a smaller copy (480 px high) near the left edge; or the sharp one under heavy film grain (the worst case for a PNG's size).
 */
export type FaceShot = 'none' | 'sharp' | 'blurred' | 'two' | 'small-left' | 'grainy'

const BACKGROUND = 'color=c=0x606070:s=1280x720:r=25'

/** The filter graph for one stretch, reading the portrait from input `index` and ending in `[v<index>]`. */
function shotGraph(shot: FaceShot, index: number, seconds: number): string {
  const background = `${BACKGROUND}:d=${seconds}[bg${index}]`
  const out = `[v${index}]`
  const portrait = `[${index}:v]`
  switch (shot) {
    case 'none': return `${BACKGROUND}:d=${seconds}${out}`
    case 'sharp': return `${background};${portrait}scale=-2:600[p${index}];[bg${index}][p${index}]overlay=(W-w)/2:(H-h)/2:shortest=1${out}`
    case 'blurred': return `${background};${portrait}scale=-2:600,gblur=sigma=12[p${index}];[bg${index}][p${index}]overlay=(W-w)/2:(H-h)/2:shortest=1${out}`
    case 'two': return `${background};${portrait}scale=-2:600,split[l${index}][r${index}];[bg${index}][l${index}]overlay=60:60:shortest=1[t${index}];[t${index}][r${index}]overlay=W-w-60:60:shortest=1${out}`
    case 'grainy': return `${background};${portrait}scale=-2:600[p${index}];[bg${index}][p${index}]overlay=(W-w)/2:(H-h)/2:shortest=1,noise=alls=60:allf=t${out}`
    case 'small-left': return `${background};${portrait}scale=-2:480[p${index}];[bg${index}][p${index}]overlay=40:(H-h)/2:shortest=1${out}`
  }
}

/** Writes a 25 fps 1280x720 clip (no audio) of these stretches, each `seconds` long, in order, and returns its path. */
export function makeFaceClip(dir: string, name: string, shots: readonly FaceShot[], seconds: number): string {
  const path = join(dir, name)
  const inputs = shots.flatMap(() => ['-loop', '1', '-framerate', '25', '-t', String(seconds), '-i', PORTRAIT])
  const graph = [...shots.map((shot, i) => shotGraph(shot, i, seconds)), `${shots.map((_, i) => `[v${i}]`).join('')}concat=n=${shots.length}:v=1:a=0,format=yuv420p`].join(';')
  execFileSync('ffmpeg', ['-n', '-loglevel', 'error', ...inputs, '-filter_complex', graph, '-c:v', 'libx264', path])
  return path
}

/** Where the build machines keep the Python that has Whisper and MediaPipe: ~/whisper-venv, and /home/user/whisper-venv (the cloud sandbox, whose home is /root). */
const VENVS: readonly string[] = [join(homedir(), 'whisper-venv'), '/home/user/whisper-venv']

/**
 * The environment for a real MediaPipe run: VE_PYTHON when it is set, else the first of the build machines' venvs that is there,
 * else nothing (the platform's default Python). The models are VE_FACE_MODEL / VE_CUTOUT_MODEL when set, else the repo's models/ ones.
 */
export function realFaceEnv(): NodeJS.ProcessEnv {
  // the model paths pass through when set (the push guard's fresh copy has no models/ folder and points at the clone's)
  const models = Object.fromEntries(['VE_FACE_MODEL', 'VE_CUTOUT_MODEL'].flatMap((name) => (process.env[name] === undefined ? [] : [[name, process.env[name]]])))
  if (process.env.VE_PYTHON !== undefined) return { ...models, VE_PYTHON: process.env.VE_PYTHON }
  const python = VENVS.map((venv) => join(venv, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')).find((path) => existsSync(path))
  return python === undefined ? models : { ...models, VE_PYTHON: python }
}
