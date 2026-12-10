import type { Word } from '../domain/words.ts'

/** The one place that listens to speech. */
export interface Transcriber {
  /** The words in a 16 kHz mono WAV, in time order. Throws a UserError (exit 2) when Whisper is missing or gives nothing readable. */
  transcribe(wav: string, signal?: AbortSignal): Promise<Word[]>
}

export function createTranscriber(_env: NodeJS.ProcessEnv): Transcriber {
  return { transcribe: async () => [] }
}
