import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { SetupError, UserError } from '../domain/user-error.ts'
import { whisperPrompt } from '../domain/vocabulary.ts'
import { parseWords, type Word } from '../domain/words.ts'
import { watchForStop } from './stop-aware.ts'

/** The one place that listens to speech. */
export interface Transcriber {
  /** The words in a 16 kHz mono WAV, in time order (Whisper is told to expect the channel's `terms`, the built-in ones when absent, and `extraWords`). Throws a UserError (exit 2) when Whisper is missing or gives nothing readable. */
  transcribe(wav: string, signal?: AbortSignal, extraWords?: readonly string[], terms?: readonly string[]): Promise<Word[]>
  /** Resolves when transcribe could run (Python, Whisper and the model are there); rejects with a SetupError saying what is missing. Optional: a fake need not have it. */
  check?(signal?: AbortSignal): Promise<void>
}

const REPO = resolve(import.meta.dirname, '../..')
const SCRIPT = resolve(REPO, 'scripts/transcribe.py')

/** Whisper through the Python script; on Windows the default interpreter is `py` (python3 there is often the Store placeholder); the interpreter (VE_PYTHON) and model file (VE_WHISPER_MODEL) come from `env`. */
export function createTranscriber(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): Transcriber {
  const python = env.VE_PYTHON ?? (platform === 'win32' ? 'py' : 'python3')
  const pipInstall = platform === 'win32' && env.VE_PYTHON === undefined ? 'py -m pip install pywhispercpp' : 'pip install pywhispercpp'
  const model = resolve(REPO, env.VE_WHISPER_MODEL ?? 'models/ggml-base.en.bin')
  /** Runs the script with `args` and `input` on stdin; resolves with what it printed. A Python that cannot start is a SetupError; a failed run is told plainly. */
  const runScript = (args: readonly string[], input: string, signal: AbortSignal | undefined): Promise<string> => new Promise((done, fail) => {
    const child = spawn(python, [SCRIPT, ...args], { stdio: ['pipe', 'pipe', 'pipe'], ...(signal === undefined ? {} : { signal }) })
    // the prompt goes in on stdin, not on the command line (Windows stops a command line at 32K characters); a Python that dies before reading it is reported by its exit below
    child.stdin.on('error', () => {})
    child.stdin.end(input)
    const stop = watchForStop(child)
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString() })
    child.stderr.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-4000) })
    child.on('error', (error) => {
      if (stop.handleError(error)) return
      const missing = 'code' in error && error.code === 'ENOENT'
      fail(new SetupError(missing
        ? `Python was not found (${python}). Install Python 3 and then run: ${pipInstall}. Or set VE_PYTHON to the Python that has it.`
        : `Python could not be started from ${python}; set VE_PYTHON to your Python program.`, error.message))
    })
    child.on('close', (status) => {
      if (stop.wasStopped()) return fail(new UserError('Whisper was stopped before it finished.', 2))
      if (status !== 0) return fail(new UserError(explainFailure(stderr, pipInstall), 2, stderr))
      done(stdout)
    })
  })
  const modelMissing = (): SetupError | undefined => (existsSync(model)
    ? undefined
    : new SetupError(`The Whisper model file is missing (${model}). Download ggml-base.en.bin into the models folder, or set VE_WHISPER_MODEL to where it is.`))
  return {
    async check(signal) {
      const missing = modelMissing()
      if (missing !== undefined) throw missing
      // the script only loads Whisper and exits; any failure here is this machine's, not a video's
      await runScript(['--check'], '', signal).catch((error: unknown) => {
        if (error instanceof UserError && !(error instanceof SetupError) && !signal?.aborted) throw new SetupError(error.message, error.details)
        throw error
      })
    },
    async transcribe(wav, signal, extraWords, terms) {
      const missing = modelMissing()
      if (missing !== undefined) throw missing
      return parseWords(await runScript([model, wav], whisperPrompt(extraWords, terms), signal))
    },
  }
}

/** The owner-facing sentence for a Python run that failed; the raw stderr goes to the error's details only. */
function explainFailure(stderr: string, pipInstall: string): string {
  if (/ModuleNotFoundError.*pywhispercpp/.test(stderr)) return `Whisper is not installed. Install it with: ${pipInstall}`
  if (/failed to (load|open)|bad magic|invalid model/i.test(stderr)) {
    return 'The speech model file looks broken or incomplete: download ggml-base.en.bin again into models/.'
  }
  return 'Whisper could not listen to the video.'
}
