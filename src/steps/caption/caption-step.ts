import type { Step } from '../step.ts'
import type { CaptionResult } from './caption-command.ts'

/** What the owner asked for, already checked. */
export interface CaptionArgs { readonly video: string; readonly outDir: string }

export const captionStep: Step<CaptionArgs, CaptionResult> = {
  positionals: 1,
  usage: () => 'caption <video> [--out <folder>]',
  flags: () => ({ '--out': '--out needs a folder, for example --out edits' }),
  parse: () => ({ video: '', outDir: '' }),
  run: async () => ({ videoPath: '', srtPath: '', wordsPath: '', wordCount: 0, lineCount: 0 }),
  format: () => '',
}
