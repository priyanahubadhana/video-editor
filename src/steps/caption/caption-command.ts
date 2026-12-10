import type { Ffmpeg } from '../../adapters/ffmpeg.ts'
import type { OutputFolder } from '../../adapters/output-folder.ts'
import type { Transcriber } from '../../adapters/whisper.ts'
import type { CaptionLine } from '../../domain/caption-lines.ts'
import type { Word } from '../../domain/words.ts'

export interface CaptionRequest {
  readonly video: string
  readonly output: OutputFolder
  readonly ffmpeg: Ffmpeg
  readonly transcriber: Transcriber
  readonly signal?: AbortSignal
}

/** What a finished caption run saved in words.json: where the words came from, the words and the lines made from them. */
export interface WordsFile { readonly source: string; readonly words: readonly Word[]; readonly lines: readonly CaptionLine[] }

export interface CaptionResult {
  readonly videoPath: string
  readonly srtPath: string
  readonly wordsPath: string
  readonly wordCount: number
  readonly lineCount: number
}

export async function runCaption(_request: CaptionRequest): Promise<CaptionResult> {
  return { videoPath: '', srtPath: '', wordsPath: '', wordCount: 0, lineCount: 0 }
}
