import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { CAPTIONS_TEMP_PREFIX } from '../../adapters/stale-temp.ts'
import { trimmedIf } from '../../domain/video-size.ts'
import { basename, extname, join, resolve } from 'node:path'
import type { Ffmpeg, SilenceOptions } from '../../adapters/ffmpeg.ts'
import type { OutputFolder } from '../../adapters/output-folder.ts'
import type { Transcriber } from '../../adapters/whisper.ts'
import { groupLines, type CaptionLine } from '../../domain/caption-lines.ts'
import { applyFixes, type Fix } from '../../domain/fixes.ts'
import { fitWordsToSpeech } from '../../domain/fit-words.ts'
import { captionPlacementFor } from '../../domain/caption-style.ts'
import { CHANNEL_TERMS } from '../../domain/vocabulary.ts'
import { UserError } from '../../domain/user-error.ts'
import { buildAss } from '../../render/captions-ass.ts'
import { toSrt } from '../../render/srt.ts'
import { markFillers, type Word } from '../../domain/words.ts'

export interface CaptionRequest {
  readonly video: string
  readonly output: OutputFolder
  readonly ffmpeg: Ffmpeg
  readonly transcriber: Transcriber
  readonly signal?: AbortSignal
  /** Corrections to apply to what Whisper heard. */
  readonly fixes?: readonly Fix[]
  /** The owner's own words (from --words), told to Whisper and kept on one line. */
  readonly extraWords?: readonly string[]
}

/** What a finished caption run saved in words.json: where the words came from, the words and the lines made from them. */
export interface WordsFile { readonly source: string; readonly words: readonly Word[]; readonly lines: readonly CaptionLine[] }

export interface CaptionResult {
  readonly videoPath: string
  readonly srtPath: string
  readonly wordsPath: string
  readonly wordCount: number
  readonly lineCount: number
  /** True when the picture had an odd width or height and was trimmed by one pixel to render. */
  readonly trimmed?: boolean
}

/** What counts as a silence when fitting words to the speech. */
const SILENCE: SilenceOptions = { noiseDb: -35, minSilence: 0.2 }

const FONTS_DIR = resolve(import.meta.dirname, '../../../assets/fonts')

/** Listens to `video`, burns word captions into a copy, and writes <name>.captioned.mp4, .srt and .words.json into the output folder. */
export async function runCaption({ video, output, ffmpeg, transcriber, signal, fixes = [], extraWords = [] }: CaptionRequest): Promise<CaptionResult> {
  output.assertWritable()
  const info = ffmpeg.probe(video)
  if (!ffmpeg.hasAudio(video)) throw new UserError(`${video} has no audio track, so there is nothing to caption.`, 1)
  const size = ffmpeg.videoSize(video)

  const work = mkdtempSync(join(tmpdir(), CAPTIONS_TEMP_PREFIX))
  try {
    const wav = join(work, 'audio.wav')
    await ffmpeg.extractAudio(video, wav, signal)
    const heard = await transcriber.transcribe(wav, signal, extraWords)
    // Whisper's times run on over silences; the real speech edges come from silence detection on the same audio
    const words = applyFixes(markFillers(fitWordsToSpeech(heard, ffmpeg.detectSilence(video, SILENCE, info), info.seconds)), fixes)
    const spoken = words.filter((word) => word.filler !== true)
    if (spoken.length === 0) throw new UserError(`${video} has no speech I could hear, so there is nothing to caption.`, 1)
    const lines = groupLines(spoken, [...CHANNEL_TERMS, ...extraWords], captionPlacementFor(size).layout.limits)
    const ass = join(work, 'captions.ass')
    writeFileSync(ass, buildAss(lines, size))

    const claim = output.claim(basename(video, extname(video)), 'captioned', ['mp4', 'srt'], 'words.json')
    try {
      await ffmpeg.burnSubtitles(video, ass, FONTS_DIR, claim.partialPath('mp4'), signal)
      claim.writeText('srt', toSrt(lines))
    } catch (error) {
      claim.abandon()
      throw error
    }
    const files = claim.commit({ source: resolve(video), words, lines } satisfies WordsFile)
    const videoPath = files.artifacts['mp4']
    const srtPath = files.artifacts['srt']
    if (videoPath === undefined || srtPath === undefined) throw new Error('The render finished but left no video or subtitles to commit')
    return { videoPath, srtPath, wordsPath: files.jsonPath, wordCount: spoken.length, lineCount: lines.length, ...trimmedIf(size) }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}
