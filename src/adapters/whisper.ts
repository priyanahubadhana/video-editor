import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { UserError } from '../domain/user-error.ts'
import { parseWords, type Word } from '../domain/words.ts'

/** The one place that listens to speech. */
export interface Transcriber {
  /** The words in a 16 kHz mono WAV, in time order. Throws a UserError (exit 2) when Whisper is missing or gives nothing readable. */
  transcribe(wav: string, signal?: AbortSignal): Promise<Word[]>
}

const REPO = resolve(import.meta.dirname, '../..')
const SCRIPT = resolve(REPO, 'scripts/transcribe.py')
/** Words Whisper tends to mishear, given to it up front. */
const VOCABULARY = 'Prompt to Product. AI, Claude, prompts.'

/** Whisper through the Python script; the interpreter (VE_PYTHON) and model file (VE_WHISPER_MODEL) come from `env`. */
export function createTranscriber(env: NodeJS.ProcessEnv): Transcriber {
  const python = env.VE_PYTHON ?? 'python3'
  const model = resolve(REPO, env.VE_WHISPER_MODEL ?? 'models/ggml-base.en.bin')
  return {
    transcribe: (wav, signal) => new Promise((done, fail) => {
      if (!existsSync(model)) {
        return fail(new UserError(`The Whisper model file is missing (${model}). Download ggml-base.en.bin into the models folder, or set VE_WHISPER_MODEL to where it is.`, 2))
      }
      const child = spawn(python, [SCRIPT, model, wav, VOCABULARY], { stdio: ['ignore', 'pipe', 'pipe'], ...(signal === undefined ? {} : { signal }) })
      let stdout = ''
      child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString() })
      child.on('error', (error) => {
        const missing = 'code' in error && error.code === 'ENOENT'
        fail(new UserError(missing
          ? `Python was not found (${python}). Install Python 3 and then run: pip install pywhispercpp. Or set VE_PYTHON to the Python that has it.`
          : `Python could not run (${python}): ${error.message}`, 2))
      })
      child.on('close', () => { try { done(parseWords(stdout)) } catch (error) { fail(error) } })
    }),
  }
}
