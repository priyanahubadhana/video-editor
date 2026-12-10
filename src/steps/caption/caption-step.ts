import { readUserFile } from '../../adapters/user-file.ts'
import { parseFixes, type Fix } from '../../domain/fixes.ts'
import { parseVocabulary } from '../../domain/vocabulary.ts'
import { UserError } from '../../domain/user-error.ts'
import { TRIMMED_NOTE } from '../../domain/video-size.ts'
import type { Step } from '../step.ts'
import { runCaption, type CaptionResult } from './caption-command.ts'

/** What the owner asked for, already checked. */
export interface CaptionArgs {
  readonly video: string
  readonly outDir: string
  /** The owner's words from --words, when given. */
  readonly extraWords?: readonly string[]
  /** The owner's corrections from --fix, when given. */
  readonly fixes?: readonly Fix[]
}

/** The caption step: its flags, its parsing, its run and its summary line, all in this folder. */
export const captionStep: Step<CaptionArgs, CaptionResult> = {
  positionals: 1,
  usage: () => 'caption <video> [--out <folder>] [--words <words.txt>] [--fix <fixes.txt>]',
  flags: () => ({
    '--out': '--out needs a folder, for example --out edits',
    '--words': '--words needs a file, for example --words words.txt',
    '--fix': '--fix needs a file, for example --fix fixes.txt',
  }),
  parse([video], flags) {
    if (video === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    const outDir = flags.get('--out') ?? 'out'
    if (outDir === '') throw new UserError(this.flags()['--out'] ?? '', 1)
    const wordsFile = flags.get('--words')
    const fixesFile = flags.get('--fix')
    return {
      video, outDir,
      ...(wordsFile === undefined ? {} : { extraWords: parseVocabulary(readUserFile(wordsFile, '--words', 'list of words'), wordsFile) }),
      ...(fixesFile === undefined ? {} : { fixes: parseFixes(readUserFile(fixesFile, '--fix', 'list of fixes'), fixesFile) }),
    }
  },
  run({ video, outDir, extraWords, fixes }, env) {
    if (env.transcriber === undefined) throw new Error('The caption step was run without a transcriber')
    return runCaption({
      video, output: env.outputFolder(outDir), ffmpeg: env.ffmpeg, transcriber: env.transcriber,
      ...(extraWords === undefined ? {} : { extraWords }), ...(fixes === undefined ? {} : { fixes }),
      ...(env.signal === undefined ? {} : { signal: env.signal }),
    })
  },
  format: ({ videoPath, srtPath, wordCount, lineCount, trimmed }) => `Captioned ${wordCount} words in ${lineCount} lines: ${videoPath} (subtitles: ${srtPath})${trimmed === true ? `, ${TRIMMED_NOTE}` : ''}`,
}
