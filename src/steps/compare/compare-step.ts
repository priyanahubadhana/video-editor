import type { Comparison } from '../../domain/compare-style.ts'
import type { Step } from '../step.ts'

/** What the owner asked for, already checked. */
export interface CompareArgs {
  readonly video: string
  readonly styleId: string
  readonly outDir: string
}

export interface CompareResult { readonly comparison: Comparison; readonly text: string }

/** The compare step (stub). */
export const compareStep: Step<CompareArgs, CompareResult> = {
  positionals: 1,
  usage: () => 'compare <video> --style <name|preset.json> [--out <folder>]',
  flags: () => ({ '--style': 'needs a style', '--out': 'needs a folder' }),
  parse: ([video], flags) => ({ video: video ?? '', styleId: flags.get('--style') ?? '', outDir: 'out' }),
  async run() { return { comparison: { rows: [] }, text: '' } },
  format: ({ text }) => text,
}
