import { trimmedIf } from '../../domain/video-size.ts'
import { basename, extname, resolve } from 'node:path'
import type { SilenceOptions } from '../../adapters/ffmpeg.ts'
import type { Stage, StepEnv } from '../step.ts'
import { TRIMMED_NOTE } from '../../domain/video-size.ts'
import { groupLines, type CaptionLine } from '../../domain/caption-lines.ts'
import { applyFixes, type Fix } from '../../domain/fixes.ts'
import { fitWordsToSpeech } from '../../domain/fit-words.ts'
import { captionPlacementFor, type CaptionLook } from '../../domain/caption-style.ts'
import { DEFAULT_STYLE } from '../../domain/style.ts'
import { UserError } from '../../domain/user-error.ts'
import { buildAss, subtitlesFilter } from '../../render/captions-ass.ts'
import { toSrt } from '../../render/srt.ts'
import { markFillers, type Word } from '../../domain/words.ts'

/** What to tell the listener and how to fix what it heard, and where to put the result. */
export interface CaptionOptions {
  readonly outDir: string
  /** Corrections to apply to what Whisper heard. */
  readonly fixes?: readonly Fix[]
  /** The owner's own words (from --words), told to Whisper and kept on one line. */
  readonly extraWords?: readonly string[]
  /** How the captions look; the default style's when absent. */
  readonly look?: CaptionLook
  /** The channel's own words, told to Whisper and kept on one line; the default style's when absent. */
  readonly terms?: readonly string[]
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
export async function runCaption(video: string, { outDir, fixes = [], extraWords = [], look = DEFAULT_STYLE.caption, terms = DEFAULT_STYLE.terms }: CaptionOptions, { ffmpeg, outputFolder, transcriber, signal }: StepEnv): Promise<CaptionResult> {
  const output = outputFolder(outDir)
  output.assertWritable()
  const info = ffmpeg.probe(video)
  if (!ffmpeg.hasAudio(video)) throw new UserError(`${video} has no audio track, so there is nothing to caption.`, 1)
  const size = ffmpeg.videoSize(video)

  return output.withWorkFolder(async (work) => {
    const wav = work.path('audio.wav')
    await ffmpeg.extractAudio(video, wav, signal)
    const heard = await transcriber.transcribe(wav, signal, extraWords, terms)
    // Whisper's times run on over silences; the real speech edges come from silence detection on the same audio
    const words = applyFixes(markFillers(fitWordsToSpeech(heard, await ffmpeg.detectSilence(video, SILENCE, info, signal), info.seconds)), fixes)
    const spoken = words.filter((word) => word.filler !== true)
    if (spoken.length === 0) throw new UserError(`${video} has no speech I could hear, so there is nothing to caption.`, 1)
    const lines = groupLines(spoken, [...terms, ...extraWords], captionPlacementFor(size, look).layout.limits)
    const ass = work.writeText('captions.ass', buildAss(lines, size, { look }))

    const made = await output.produce({ base: basename(video, extname(video)), step: 'captioned', artifacts: ['mp4', 'srt'], dataExtension: 'words.json' }, async (partials) => {
      await ffmpeg.reencode(video, [subtitlesFilter(ass, FONTS_DIR)], partials.partialPath('mp4'), signal)
      partials.writeText('srt', toSrt(lines))
      return { source: resolve(video), words, lines } satisfies WordsFile
    })
    return { videoPath: made.files.mp4, srtPath: made.files.srt, wordsPath: made.dataPath, wordCount: spoken.length, lineCount: lines.length, ...trimmedIf(size) }
  })
}

/** The caption's one line: how many words and lines, and where the files are. */
export const formatCaption = ({ videoPath, srtPath, wordCount, lineCount, trimmed }: CaptionResult): string => `Captioned ${wordCount} words in ${lineCount} lines: ${videoPath} (subtitles: ${srtPath})${trimmed === true ? `, ${TRIMMED_NOTE}` : ''}`

/** The caption as a stage of `edit`. */
export const captionStage: Stage<CaptionOptions, CaptionResult> = { name: 'caption', run: runCaption, format: formatCaption, report: formatCaption }
