import { chooseTitle, splitTitle } from '../../domain/thumb-title.ts'
import { layoutThumbnail } from '../../domain/thumb-layout.ts'
import { UserError } from '../../domain/user-error.ts'
import type { FlagValues, Step } from '../step.ts'
import { FLAG_HELP, outDirFrom } from '../flags.ts'
import { thumbStage, type ThumbOptions, type ThumbResult } from './thumb-command.ts'

/** What the owner asked for, already checked: the video (only read) and, when given, a title that fits every variant. */
export interface ThumbArgs extends ThumbOptions {
  readonly video: string
}

/** What to say when --title has no words after it. */
export const TITLE_HELP = '--title needs the words, for example --title "Claude edits my videos"'

/** A size-only stand-in for the person, to check the title fits each variant before any work. */
const ANY_CUTOUT = { href: '', width: 4, height: 5 }

/** The given title, checked now: at most 4 words, lines of at most 14 characters, and fitting the boxes of all three variants. */
function checkedTitle(given: string): string {
  const title = chooseTitle(given, [])
  for (const variant of [1, 2, 3] as const) layoutThumbnail(splitTitle(title), ANY_CUTOUT, variant)
  return title
}

/** The checked `--title` among the flags, as options to spread ({} when not given). */
export function titleFrom(flags: FlagValues): { readonly title?: string } {
  const title = flags.get('--title')
  return title === undefined ? {} : { title: checkedTitle(title) }
}

/** The thumb step: its flags, its parsing, its run and its summary line, all in this folder. */
export const thumbStep: Step<ThumbArgs, ThumbResult> = {
  positionals: 1,
  usage: () => 'thumb <video> [--title "..."] [--out <folder>]',
  flags: () => ({ '--title': TITLE_HELP, '--out': FLAG_HELP.out }),
  parse([video], flags) {
    if (video === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    return { video, outDir: outDirFrom(flags), ...titleFrom(flags) }
  },
  run: ({ video, ...options }, env) => thumbStage.run(video, options, env),
  format: thumbStage.format,
}
