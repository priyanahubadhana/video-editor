import { UserError } from '../../domain/user-error.ts'
import type { Step } from '../step.ts'
import { cutStage, type CutOptions, type CutResult } from './cut-command.ts'
import { FLAG_HELP, outDirFrom, styleFrom, styleHelp, styleUsage } from '../flags.ts'
import { cutSettingsOf } from './settings.ts'

/** What the owner asked for, already checked. */
export interface CutArgs extends CutOptions {
  readonly clip: string
}

/** The cut step: its flags, its parsing, its run and its summary line, all in this folder. */
export const cutStep: Step<CutArgs, CutResult> = {
  positionals: 1,
  usage: () => `cut <clip> [${styleUsage()}] [--noise <dB>] [--out <folder>]`,
  flags: () => ({
    '--style': styleHelp(),
    '--noise': '--noise needs a number in dB, for example --noise -30',
    '--out': FLAG_HELP.out,
  }),
  parse([clip], flags) {
    if (clip === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    const style = cutSettingsOf(styleFrom(flags))
    const noiseText = flags.get('--noise')
    const noiseDb = noiseText === undefined ? style.noiseDb : Number(noiseText)
    if (noiseText?.trim() === '' || !Number.isFinite(noiseDb)) throw new UserError(this.flags()['--noise'] ?? '', 1)
    return { clip, settings: { ...style, noiseDb }, outDir: outDirFrom(flags) }
  },
  run: ({ clip, ...options }, env) => cutStage.run(clip, options, env),
  format: cutStage.format,
}
