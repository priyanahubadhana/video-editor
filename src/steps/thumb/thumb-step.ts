import { UserError } from '../../domain/user-error.ts'
import type { Step } from '../step.ts'
import { FLAG_HELP } from '../flags.ts'
import { thumbStage, type ThumbOptions, type ThumbResult } from './thumb-command.ts'

export interface ThumbArgs extends ThumbOptions {
  readonly video: string
}

export const thumbStep: Step<ThumbArgs, ThumbResult> = {
  positionals: 1,
  usage: () => 'thumb <video> [--title "..."] [--out <folder>]',
  flags: () => ({ '--title': '--title needs the words, for example --title "Claude edits my videos"', '--out': FLAG_HELP.out }),
  parse([video]) {
    if (video === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    return { video, outDir: 'out' }
  },
  run: ({ video, ...options }, env) => thumbStage.run(video, options, env),
  format: thumbStage.format,
}
