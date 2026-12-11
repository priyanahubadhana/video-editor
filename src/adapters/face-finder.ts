import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { isRecord } from '../domain/is-record.ts'
import type { Box, Face, Point, SampledFrame } from '../domain/frame-picker.ts'
import { SetupError, UserError } from '../domain/user-error.ts'
import { watchForStop } from './stop-aware.ts'

/** The one place that looks for faces in a video: ffmpeg samples the frames and pipes them into the MediaPipe helper (scripts/find-faces.py). */
export interface FaceFinder {
  /** The faces in frames sampled every SAMPLE_EVERY_SECONDS (at most 640 px wide), in time order. Throws a UserError (exit 2) when a tool is missing or fails. */
  findFaces(video: string, signal?: AbortSignal): Promise<SampledFrame[]>
  /** Resolves when findFaces could run (Python, MediaPipe and the model load); rejects with a SetupError saying what is missing. */
  check(signal?: AbortSignal): Promise<void>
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
  const pipInstall = platform === 'win32' && env.VE_PYTHON === undefined ? 'py -m pip install mediapipe' : 'pip install mediapipe'
  const model = resolve(REPO, env.VE_FACE_MODEL ?? 'models/blaze_face_short_range.tflite')
  const needModel = (): void => {
    if (!existsSync(model)) {
      throw new SetupError(`The face model file is missing (${model}). Get it with: node scripts/fetch-face-model.mjs (it downloads blaze_face_short_range.tflite into the models folder), or set VE_FACE_MODEL to where it is.`)
    }
  }
  const pythonCouldNotStart = (error: Error): SetupError => new SetupError('code' in error && error.code === 'ENOENT'
    ? `Python was not found (${python}). Install Python 3 and then run: ${pipInstall}. Or set VE_PYTHON to the Python that has it.`
    : `Python could not be started from ${python}; set VE_PYTHON to your Python program.`, error.message)
  const helperFailed = (stderr: string): UserError => new UserError(explainFailure(stderr, pipInstall), 2, stderr)
  return {
    async findFaces(video, signal) {
      needModel()
      return parseFrames(await runHelper({ python, args: [model], video, signal, pythonCouldNotStart, helperFailed }))
    },
    async check(signal) {
      needModel()
      // the helper only loads MediaPipe and the model and exits; any failure here is this machine's, not a video's
      await runHelper({ python, args: ['--check', model], signal, pythonCouldNotStart, helperFailed }).catch((error: unknown) => {
        if (error instanceof UserError && !(error instanceof SetupError) && signal?.aborted !== true) throw new SetupError(error.message, error.details)
        throw error
      })
    },
  }
}

interface HelperRun {
  readonly python: string
  readonly args: readonly string[]
  /** The video whose sampled frames go to the helper's stdin; none for a check. */
  readonly video?: string
  readonly signal?: AbortSignal | undefined
  readonly pythonCouldNotStart: (error: Error) => SetupError
  /** The owner's sentence for a helper that ran and failed, from its stderr. */
  readonly helperFailed: (stderr: string) => UserError
}

/** Runs the helper (with ffmpeg piping the video's frames into it); resolves with what it printed once both have exited. */
function runHelper({ python, args, video, signal, pythonCouldNotStart, helperFailed }: HelperRun): Promise<string> {
  return new Promise((done, fail) => {
    const withSignal = signal === undefined ? {} : { signal }
    const helper = spawn(python, [SCRIPT, ...args], { stdio: ['pipe', 'pipe', 'pipe'], ...withSignal })
    const sampler = video === undefined
      ? undefined
      : spawn('ffmpeg', ['-nostdin', '-loglevel', 'error', '-i', inputPath(video), '-map', '0:v:0', '-vf', SAMPLE_FILTER, '-f', 'image2pipe', '-c:v', 'ppm', '-'], { stdio: ['ignore', 'pipe', 'pipe'], ...withSignal })
    // a helper that dies before reading every frame is reported by its own exit below
    helper.stdin.on('error', () => {})
    if (sampler === undefined) helper.stdin.end()
    else sampler.stdout.pipe(helper.stdin)
    const helperStop = watchForStop(helper)
    const samplerStop = sampler === undefined ? undefined : watchForStop(sampler)
    let stdout = ''
    let helperErr = ''
    let samplerErr = ''
    let failure: UserError | undefined
    helper.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString() })
    helper.stderr.on('data', (chunk: Buffer) => { helperErr = (helperErr + chunk.toString()).slice(-4000) })
    sampler?.stderr.on('data', (chunk: Buffer) => { samplerErr = (samplerErr + chunk.toString()).slice(-4000) })
    helper.on('error', (error) => {
      if (helperStop.handleError(error)) return
      failure ??= pythonCouldNotStart(error)
      sampler?.kill()
    })
    sampler?.on('error', (error) => {
      if (samplerStop?.handleError(error) === true) return
      failure ??= new SetupError('code' in error && error.code === 'ENOENT' ? 'ffmpeg is not installed or not on PATH. Install ffmpeg and try again.' : `ffmpeg could not run: ${error.message}`)
      helper.stdin.end()
    })
    helper.on('close', (status) => {
      // ffmpeg would wait forever on a pipe nobody reads: stop it when the helper failed, and let it finish into nowhere otherwise
      if (status !== 0) sampler?.kill()
      else sampler?.stdout.resume()
    })
    const exited = (child: ChildProcess): Promise<number | null> => new Promise((closed) => {
      if (child.exitCode !== null || child.signalCode !== null) closed(child.exitCode)
      else child.on('close', (status) => closed(status))
    })
    void Promise.all([exited(helper), sampler === undefined ? Promise.resolve(0) : exited(sampler)]).then(([helperStatus, samplerStatus]) => {
      if (helperStop.wasStopped() || samplerStop?.wasStopped() === true) return fail(new UserError('Looking for faces was stopped before it finished.', 2))
      if (failure !== undefined) return fail(failure)
      // a failed helper first: when it fails, ffmpeg is stopped on purpose
      if (helperStatus !== 0) return fail(helperFailed(helperErr))
      if (samplerStatus !== 0) return fail(new UserError(`ffmpeg could not read the video ${video ?? ''}.`, 2, samplerErr))
      return done(stdout)
    })
  })
}

/** The owner-facing sentence for a helper run that failed; the raw stderr goes to the error's details only. */
function explainFailure(stderr: string, pipInstall: string): string {
  if (/ModuleNotFoundError.*mediapipe/.test(stderr)) return `MediaPipe is not installed. Install it with: ${pipInstall}`
  if (/lib(EGL|GLESv2)\.so/.test(stderr)) return 'MediaPipe needs the OpenGL ES libraries (libEGL, libGLESv2), which this computer is missing. On Ubuntu or Debian: sudo apt install libegl1 libgles2'
  return 'The face finder could not look at the video.'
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
