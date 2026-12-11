import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { isRecord } from '../domain/is-record.ts'
import type { Box, Face, Point, SampledFrame } from '../domain/frame-picker.ts'
import { SetupError, UserError } from '../domain/user-error.ts'

/** The one place that looks for faces in a video: ffmpeg samples the frames and pipes them into the MediaPipe helper (scripts/find-faces.py). */
export interface FaceFinder {
  /** The faces in frames sampled every SAMPLE_EVERY_SECONDS (at most 640 px wide), in time order. Throws a UserError (exit 2) when a tool is missing or fails. */
  findFaces(video: string, signal?: AbortSignal): Promise<SampledFrame[]>
}

/** How often a frame is looked at, seconds. */
export const SAMPLE_EVERY_SECONDS = 0.5

const REPO = resolve(import.meta.dirname, '../..')
const SCRIPT = resolve(REPO, 'scripts/find-faces.py')

/** The frames go to the helper at most this wide: plenty for a face detector that looks at 128x128, and light on the pipe. */
const SAMPLE_FILTER = `fps=${1 / SAMPLE_EVERY_SECONDS},scale='min(640,iw)':-2`

/** MediaPipe through the Python helper; the interpreter (VE_PYTHON, else `py` on Windows and python3 elsewhere) and model file (VE_FACE_MODEL) come from `env`. */
export function createFaceFinder(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): FaceFinder {
  const python = env.VE_PYTHON ?? (platform === 'win32' ? 'py' : 'python3')
  const model = resolve(REPO, env.VE_FACE_MODEL ?? 'models/blaze_face_short_range.tflite')
  return {
    async findFaces(video) {
      if (!existsSync(model)) {
        throw new SetupError(`The face model file is missing (${model}). Get it with: node scripts/fetch-face-model.mjs (it downloads blaze_face_short_range.tflite into the models folder), or set VE_FACE_MODEL to where it is.`)
      }
      const sampler = spawn('ffmpeg', ['-nostdin', '-loglevel', 'error', '-i', inputPath(video), '-map', '0:v:0', '-vf', SAMPLE_FILTER, '-f', 'image2pipe', '-c:v', 'ppm', '-'], { stdio: ['ignore', 'pipe', 'pipe'] })
      const helper = spawn(python, [SCRIPT, model], { stdio: ['pipe', 'pipe', 'pipe'] })
      sampler.stdout.pipe(helper.stdin)
      let stdout = ''
      helper.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString() })
      const status = await new Promise<number | null>((done) => helper.on('close', done))
      if (status !== 0) throw new UserError('The face finder could not look at the video.', 2)
      return parseFrames(stdout)
    },
  }
}

/** A path ffmpeg reads as a file, never as an option or a protocol (a name starting with "-" or holding ":"). */
const inputPath = (video: string): string => (video.startsWith('-') || video.includes(':') ? resolve(video) : video)

/** The helper's JSON, read at the boundary: each frame timed by its place in the list. */
function parseFrames(json: string): SampledFrame[] {
  const unreadable = (): UserError => new UserError('The face finder gave an answer that could not be read.', 2, json.slice(0, 4000))
  let value: unknown
  try { value = JSON.parse(json) } catch { throw unreadable() }
  if (!Array.isArray(value)) throw unreadable()
  return value.map((frame: unknown, i): SampledFrame => {
    if (!isRecord(frame) || !isNumber(frame.width) || !isNumber(frame.height) || !Array.isArray(frame.faces)) throw unreadable()
    const faces = frame.faces.map((face: unknown): Face => {
      const read = isRecord(face) ? readFace(face) : undefined
      if (read === undefined) throw unreadable()
      return read
    })
    return { seconds: i * SAMPLE_EVERY_SECONDS, width: frame.width, height: frame.height, faces }
  })
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

function readPoint(value: unknown): Point | undefined {
  return isRecord(value) && isNumber(value.x) && isNumber(value.y) ? { x: value.x, y: value.y } : undefined
}

function readBox(value: unknown): Box | undefined {
  return isRecord(value) && isNumber(value.x) && isNumber(value.y) && isNumber(value.width) && isNumber(value.height)
    ? { x: value.x, y: value.y, width: value.width, height: value.height }
    : undefined
}

function readFace(face: Record<string, unknown>): Face | undefined {
  const box = readBox(face.box)
  const leftEye = readPoint(face.leftEye)
  const rightEye = readPoint(face.rightEye)
  if (box === undefined || leftEye === undefined || rightEye === undefined || !isNumber(face.sharpness)) return undefined
  return { box, leftEye, rightEye, sharpness: face.sharpness }
}
