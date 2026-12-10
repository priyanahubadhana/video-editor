import { UserError } from '../../domain/user-error.ts'
import { DEFAULT_FOCUS, type Focus } from '../../domain/zoom-plan.ts'
import { STYLES } from '../../domain/style.ts'
import type { Step } from '../step.ts'
import { zoomStage, type ZoomOptions, type ZoomResult } from './zoom-command.ts'
import { FLAG_HELP, outDirFrom } from '../flags.ts'

/** What the owner asked for, already checked: --cut-list and --strength when given (a strength style name is already its number). */
export interface ZoomArgs extends ZoomOptions {
  readonly video: string
}

/** The strongest zoom a number may ask for: past this, the crop gets too soft. */
const MAX_STRENGTH = 1.3

/** Digits, then optionally a point and digits: 1, 1.12. */
const PLAIN_DECIMAL = /^\d+(\.\d+)?$/
const strengthHelp = (): string => `--strength needs a style (${[...STYLES.keys()].join(', ')}) or a number from 1 to ${MAX_STRENGTH}, for example --strength 1.12`
const focusHelp = '--focus needs two numbers from 0 to 1, across then down, for example --focus 0.5,0.4'

/** The zoom step: its flags, its parsing, its run and its summary line, all in this folder. */
export const zoomStep: Step<ZoomArgs, ZoomResult> = {
  positionals: 1,
  usage: () => `zoom <cut video> [--cut-list <file>] [--strength ${[...STYLES.keys()].join('|')}|<number>] [--focus <x,y>] [--out <folder>]`,
  flags: () => ({
    '--cut-list': '--cut-list needs the .cut.json the cut step saved, for example --cut-list out/talk.cut.json',
    '--strength': strengthHelp(),
    '--focus': focusHelp,
    '--out': FLAG_HELP.out,
  }),
  parse([video], flags) {
    if (video === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    const outDir = outDirFrom(flags)
    const cutList = flags.get('--cut-list')
    const strengthText = flags.get('--strength')
    const focusText = flags.get('--focus')
    return {
      video, outDir, focus: focusText === undefined ? DEFAULT_FOCUS : parseFocus(focusText),
      ...(cutList === undefined ? {} : { cutList }),
      ...(strengthText === undefined ? {} : { strength: parseStrength(strengthText) }),
    }
  },
  run: ({ video, ...options }, env) => zoomStage.run(video, options, env),
  format: zoomStage.format,
}

function parseStrength(text: string): number {
  const named = STYLES.get(text)?.zoom.strength
  if (named !== undefined) return named
  // plain decimals only: Number() would also take hex (0x1), exponents (1e0) and blanks
  const number = PLAIN_DECIMAL.test(text) ? Number(text) : NaN
  if (!(number >= 1 && number <= MAX_STRENGTH)) throw new UserError(strengthHelp(), 1)
  return number
}

function parseFocus(text: string): Focus {
  const [x, y, ...extra] = text.split(',').map((part) => (part.trim() === '' ? NaN : Number(part)))
  if (x === undefined || y === undefined || extra.length > 0 || !(x >= 0 && x <= 1) || !(y >= 0 && y <= 1)) throw new UserError(focusHelp, 1)
  return { x, y }
}
