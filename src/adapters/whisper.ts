import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { UserError } from '../domain/user-error.ts'
import { whisperPrompt } from '../domain/vocabulary.ts'
import { parseWords, type Word } from '../domain/words.ts'
import { watchForStop } from './stop-aware.ts'

/** The one place that listens to speech. */
export interface Transcriber {
  /** The words in a 16 kHz mono WAV, in time order (Whisper is told to expect the channel words and `extraWords`). Throws a UserError (exit 2) when Whisper is missing or gives nothing readable. */
  transcribe(wav: string, signal?: AbortSignal, extraWords?: readonly string[]): Promise<Word[]>
}

const REPO = resolve(import.meta.dirname, '../..')
const SCRIPT = resolve(REPO, 'scripts/transcribe.py')

/** Whisper through the Python script; the interpreter (VE_PYTHON) and model file (VE_WHISPER_MODEL) come from `env`. */
export function createTranscriber(env: NodeJS.ProcessEnv): Transcriber {
  const python = env.VE_PYTHON ?? 'python3'
  const model = resolve(REPO, env.VE_WHISPER_MODEL ?? 'models/ggml-base.en.bin')
  return {
    transcribe: (wav, signal, extraWords) => new Promise((done, fail) => {
      if (!existsSync(model)) {
        return fail(new UserError(`The Whisper model file is missing (${model}). Download ggml-base.en.bin into the models folder, or set VE_WHISPER_MODEL to where it is.`, 2))
      }
      const child = spawn(python, [SCRIPT, model, wav, whisperPrompt(extraWords)], { stdio: ['ignore', 'pipe', 'pipe'], ...(signal === undefined ? {} : { signal }) })
      const stop = watchForStop(child)
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString() })
      child.stderr.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-4000) })
      child.on('error', (error) => {
        if (stop.handleError(error)) return
        const missing = 'code' in error && error.code === 'ENOENT'
        fail(new UserError(missing
          ? `Python was not found (${python}). Install Python 3 and then run: pip install pywhispercpp. Or set VE_PYTHON to the Python that has it.`
          : `Python could not run (${python}): ${error.message}`, 2))
      })
      child.on('close', (status) => {
        if (stop.wasStopped()) return fail(new UserError('Whisper was stopped before it finished.', 2))
        if (status !== 0) {
          const lastLine = stderr.trim().split('\n').pop() ?? ''
          return fail(new UserError(`Whisper could not listen to the video: ${lastLine}. Install it with: pip install pywhispercpp`, 2))
        }
        try { done(parseWords(stdout)) } catch (error) { fail(error) }
      })
    }),
  }
}
