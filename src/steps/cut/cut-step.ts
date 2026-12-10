import { UserError } from '../../domain/user-error.ts'
import type { Step } from '../step.ts'
import { runCut, type CutResult } from './cut-command.ts'
import { formatCutSummary } from './cut-summary.ts'
import { CUT_STYLES, type CutSettings } from './settings.ts'

/** What the owner asked for, already checked. */
export interface CutArgs {
  readonly clip: string
  readonly settings: CutSettings
  readonly outDir: string
}

const styleIds = (): string => [...CUT_STYLES.keys()].join(', ')

/** The cut step: its flags, its parsing, its run and its summary line, all in this folder. */
export const cutStep: Step<CutArgs, CutResult> = {
  positionals: 1,
  usage: () => `cut <clip> [--style ${[...CUT_STYLES.keys()].join('|')}] [--noise <dB>] [--out <folder>]`,
  flags: () => ({
    '--style': `--style needs a style name: ${styleIds()}`,
    '--noise': '--noise needs a number in dB, for example --noise -30',
    '--out': '--out needs a folder, for example --out edits',
  }),
  parse([clip], flags) {
    if (clip === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    const styleId = flags.get('--style') ?? 'normal'
    const style = CUT_STYLES.get(styleId)
    if (style === undefined) throw new UserError(`Unknown style "${styleId}". Styles: ${styleIds()}`, 1)
    const noiseText = flags.get('--noise')
    const noiseDb = noiseText === undefined ? style.noiseDb : Number(noiseText)
    if (noiseText?.trim() === '' || !Number.isFinite(noiseDb)) throw new UserError(this.flags()['--noise'] ?? '', 1)
    const outDir = flags.get('--out') ?? 'out'
    if (outDir === '') throw new UserError(this.flags()['--out'] ?? '', 1)
    return { clip, settings: { ...style, noiseDb }, outDir }
  },
  run: ({ clip, settings, outDir }, env) => runCut({
    clip, settings, output: env.outputFolder(outDir), ffmpeg: env.ffmpeg,
    ...(env.signal === undefined ? {} : { signal: env.signal }),
    ...(env.onProgress === undefined ? {} : { onProgress: env.onProgress }),
  }),
  format: formatCutSummary,
}
