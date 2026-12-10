import { UserError } from '../../domain/user-error.ts'
import type { Step } from '../step.ts'
import { runCaption, type CaptionResult } from './caption-command.ts'

/** What the owner asked for, already checked. */
export interface CaptionArgs { readonly video: string; readonly outDir: string }

/** The caption step: its flags, its parsing, its run and its summary line, all in this folder. */
export const captionStep: Step<CaptionArgs, CaptionResult> = {
  positionals: 1,
  usage: () => 'caption <video> [--out <folder>]',
  flags: () => ({ '--out': '--out needs a folder, for example --out edits' }),
  parse([video], flags) {
    if (video === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    const outDir = flags.get('--out') ?? 'out'
    if (outDir === '') throw new UserError(this.flags()['--out'] ?? '', 1)
    return { video, outDir }
  },
  run({ video, outDir }, env) {
    if (env.transcriber === undefined) throw new Error('The caption step was run without a transcriber')
    return runCaption({
      video, output: env.outputFolder(outDir), ffmpeg: env.ffmpeg, transcriber: env.transcriber,
      ...(env.signal === undefined ? {} : { signal: env.signal }),
    })
  },
  format: ({ videoPath, srtPath, wordCount, lineCount }) => `Captioned ${wordCount} words in ${lineCount} lines: ${videoPath} (subtitles: ${srtPath})`,
}
