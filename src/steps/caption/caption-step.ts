import { UserError } from '../../domain/user-error.ts'
import type { Step } from '../step.ts'
import { FLAG_HELP, outDirFrom, wordsAndFixesFrom } from '../flags.ts'
import { captionStage, type CaptionOptions, type CaptionResult } from './caption-command.ts'

/** What the owner asked for, already checked: the owner's words from --words and corrections from --fix, when given. */
export interface CaptionArgs extends CaptionOptions {
  readonly video: string
}

/** The caption step: its flags, its parsing, its run and its summary line, all in this folder. */
export const captionStep: Step<CaptionArgs, CaptionResult> = {
  positionals: 1,
  usage: () => 'caption <video> [--out <folder>] [--words <words.txt>] [--fix <fixes.txt>]',
  flags: () => ({ '--out': FLAG_HELP.out, '--words': FLAG_HELP.words, '--fix': FLAG_HELP.fix }),
  parse([video], flags) {
    if (video === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    return { video, outDir: outDirFrom(flags), ...wordsAndFixesFrom(flags) }
  },
  run: ({ video, ...options }, env) => captionStage.run(video, options, env),
  format: captionStage.format,
}
