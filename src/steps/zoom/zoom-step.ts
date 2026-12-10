import type { Step } from '../step.ts'
import type { ZoomResult } from './zoom-command.ts'

/** What the owner asked for, already checked. */
export interface ZoomArgs {
  readonly video: string
  readonly outDir: string
}

/** The zoom step: its flags, its parsing, its run and its summary line, all in this folder. */
export const zoomStep: Step<ZoomArgs, ZoomResult> = {
  positionals: 1,
  usage: () => 'zoom <cut video>',
  flags: () => ({}),
  parse: () => ({ video: '', outDir: 'out' }),
  run: () => { throw new Error('not built yet') },
  format: () => '',
}
