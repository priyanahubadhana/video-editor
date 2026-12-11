// The one way the program runs a MediaPipe Python helper (scripts/*.py), optionally fed by ffmpeg through a pipe: the face finder and the cutout share it,
// so a missing Python, MediaPipe, OpenGL library or model reads the same everywhere, and a stop signal ends both programs.
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { SetupError, UserError } from '../domain/user-error.ts'
import { watchForStop } from './stop-aware.ts'

const REPO = resolve(import.meta.dirname, '../..')

/** What one helper is: its script, its model and the owner's sentences about them. */
export interface HelperSpec {
  /** The script under scripts/, for example 'find-faces.py'. */
  readonly script: string
  /** The model file: `env[modelEnv]` when set, else `defaultModel` (both relative to the repo). */
  readonly modelEnv: string
  readonly defaultModel: string
  /** The sentence for a model file that is not there. */
  readonly missingModel: (model: string) => string
  /** The sentence for a helper that ran and failed for no reason it could name. */
  readonly failed: string
}

/** One helper run: its arguments after the model, and the ffmpeg arguments whose stdout becomes its stdin (none: empty stdin). */
export interface HelperRun {
  readonly args: readonly string[]
  readonly ffmpegArgs?: readonly string[]
  readonly signal?: AbortSignal | undefined
  /** The sentence for a run the stop signal ended. */
  readonly stopped: string
  /** The sentence for ffmpeg failing to read its input. */
  readonly unreadable: string
}

export interface MediaPipeHelper {
  /** Runs the helper with the model and `run.args`; resolves with what it printed. Throws a UserError (exit 2) when a tool is missing or fails. */
  run(run: HelperRun): Promise<Buffer>
  /** Resolves when the helper can run (Python, MediaPipe and the model load); rejects with a SetupError saying what is missing. */
  check(signal?: AbortSignal): Promise<void>
}

/** The helper through `env`'s interpreter (VE_PYTHON, else `py` on Windows and python3 elsewhere) and model. */
export function createMediaPipeHelper(spec: HelperSpec, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): MediaPipeHelper {
  const python = env.VE_PYTHON ?? (platform === 'win32' ? 'py' : 'python3')
  const pipInstall = platform === 'win32' && env.VE_PYTHON === undefined ? 'py -m pip install mediapipe' : 'pip install mediapipe'
  const model = resolve(REPO, env[spec.modelEnv] ?? spec.defaultModel)
  const script = resolve(REPO, 'scripts', spec.script)
  const needModel = (): void => {
    if (!existsSync(model)) throw new SetupError(spec.missingModel(model))
  }
  const helper = (args: readonly string[]): Program => ({
    command: python,
    args: [script, ...args],
    couldNotStart: (error) => new SetupError('code' in error && error.code === 'ENOENT'
      ? `Python was not found (${python}). Install Python 3 and then run: ${pipInstall}. Or set VE_PYTHON to the Python that has it.`
      : `Python could not be started from ${python}; set VE_PYTHON to your Python program.`, error.message),
    failed: (stderr) => new UserError(explainFailure(stderr, pipInstall, spec.failed), 2, stderr),
  })
  return {
    async run({ args, ffmpegArgs, signal, stopped, unreadable }) {
      needModel()
      return runPiped({ helper: helper([model, ...args]), ffmpegArgs, signal, stopped, unreadable })
    },
    async check(signal) {
      needModel()
      // the helper only loads MediaPipe and the model and exits; any failure here is this machine's, not a video's
      await runPiped({ helper: helper(['--check', model]), signal, stopped: 'The check was stopped before it finished.', unreadable: '' }).catch((error: unknown) => {
        if (error instanceof UserError && !(error instanceof SetupError) && signal?.aborted !== true) throw new SetupError(error.message, error.details)
        throw error
      })
    },
  }
}

/** A program to run and the owner's sentences for it failing to start or failing. */
interface Program {
  readonly command: string
  readonly args: readonly string[]
  readonly couldNotStart: (error: Error) => SetupError
  readonly failed: (stderr: string) => UserError
}

/** ffmpeg alone (helper left out), the helper alone (ffmpegArgs left out), or ffmpeg piped into the helper. */
export interface PipedRun {
  readonly helper?: Program
  readonly ffmpegArgs?: readonly string[] | undefined
  readonly signal?: AbortSignal | undefined
  readonly stopped: string
  readonly unreadable: string
}

/** Runs ffmpeg and/or the helper; resolves with what the last of them printed once both have exited. */
export function runPiped({ helper: program, ffmpegArgs, signal, stopped, unreadable }: PipedRun): Promise<Buffer> {
  return new Promise((done, fail) => {
    const withSignal = signal === undefined ? {} : { signal }
    const helper = program === undefined ? undefined : spawn(program.command, [...program.args], { stdio: ['pipe', 'pipe', 'pipe'], ...withSignal })
    const sampler = ffmpegArgs === undefined
      ? undefined
      : spawn('ffmpeg', ['-nostdin', '-loglevel', 'error', ...ffmpegArgs], { stdio: ['ignore', 'pipe', 'pipe'], ...withSignal })
    // a helper that dies before reading every frame is reported by its own exit below
    helper?.stdin.on('error', () => {})
    if (sampler === undefined) helper?.stdin.end()
    else if (helper !== undefined) sampler.stdout.pipe(helper.stdin)
    const helperStop = helper === undefined ? undefined : watchForStop(helper)
    const samplerStop = sampler === undefined ? undefined : watchForStop(sampler)
    const stdout: Buffer[] = []
    let helperErr = ''
    let samplerErr = ''
    let failure: UserError | undefined
    ;(helper ?? sampler)?.stdout.on('data', (chunk: Buffer) => { stdout.push(chunk) })
    helper?.stderr.on('data', (chunk: Buffer) => { helperErr = (helperErr + chunk.toString()).slice(-4000) })
    sampler?.stderr.on('data', (chunk: Buffer) => { samplerErr = (samplerErr + chunk.toString()).slice(-4000) })
    helper?.on('error', (error) => {
      if (helperStop?.handleError(error) === true) return
      failure ??= program?.couldNotStart(error)
      sampler?.kill()
    })
    sampler?.on('error', (error) => {
      if (samplerStop?.handleError(error) === true) return
      failure ??= new SetupError('code' in error && error.code === 'ENOENT' ? 'ffmpeg is not installed or not on PATH. Install ffmpeg and try again.' : `ffmpeg could not run: ${error.message}`)
      helper?.stdin.end()
    })
    helper?.on('close', (status) => {
      // ffmpeg would wait forever on a pipe nobody reads: stop it when the helper failed, and let it finish into nowhere otherwise
      if (status !== 0) sampler?.kill()
      else sampler?.stdout.resume()
    })
    const exited = (child: ChildProcess | undefined): Promise<number | null> => new Promise((closed) => {
      if (child === undefined) closed(0)
      else if (child.exitCode !== null || child.signalCode !== null) closed(child.exitCode)
      else child.on('close', (status) => closed(status))
    })
    void Promise.all([exited(helper), exited(sampler)]).then(([helperStatus, samplerStatus]) => {
      if (helperStop?.wasStopped() === true || samplerStop?.wasStopped() === true) return fail(new UserError(stopped, 2))
      if (failure !== undefined) return fail(failure)
      // a failed helper first: when it fails, ffmpeg is stopped on purpose
      if (helperStatus !== 0 && program !== undefined) return fail(program.failed(helperErr))
      if (samplerStatus !== 0) return fail(new UserError(unreadable, 2, samplerErr))
      return done(Buffer.concat(stdout))
    })
  })
}

/** The owner-facing sentence for a helper run that failed; the raw stderr goes to the error's details only. */
function explainFailure(stderr: string, pipInstall: string, otherwise: string): string {
  if (/ModuleNotFoundError.*mediapipe/.test(stderr)) return `MediaPipe is not installed. Install it with: ${pipInstall}`
  if (/lib(EGL|GLESv2)\.so/.test(stderr)) return 'MediaPipe needs the OpenGL ES libraries (libEGL, libGLESv2), which this computer is missing. On Ubuntu or Debian: sudo apt install libegl1 libgles2'
  return otherwise
}

/** A path ffmpeg reads as a file, never as an option or a protocol (a name starting with "-" or holding ":"). */
export const inputPath = (video: string): string => (video.startsWith('-') || video.includes(':') ? resolve(video) : video)
