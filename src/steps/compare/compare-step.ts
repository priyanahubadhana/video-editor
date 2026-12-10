import { statSync } from 'node:fs'
import { basename } from 'node:path'
import { compare, compareText, type Comparison } from '../../domain/compare-style.ts'
import type { Style } from '../../domain/style.ts'
import { UserError } from '../../domain/user-error.ts'
import { FLAG_HELP, outDirFrom, styleFrom, styleHelp, styleUsage } from '../flags.ts'
import type { Step } from '../step.ts'
import { measureVideo } from '../learn/measure-video.ts'

/** What the owner asked for, already checked: the video (only read), the style to compare with, and where a report goes if one was asked for. */
export interface CompareArgs {
  readonly video: string
  readonly style: Style
  readonly outDir: string
  /** True when --out was given: only then is anything written. */
  readonly writeReport: boolean
}

/** What a compare found: the rows and score, and the table as printed. */
export interface CompareResult { readonly comparison: Comparison; readonly text: string; readonly reportPath?: string }

/** The compare step: measures one video the way learn does and says how far it is from a style. Read-only unless --out is given. */
export const compareStep: Step<CompareArgs, CompareResult> = {
  positionals: 1,
  usage: () => `compare <video> ${styleUsage()} [--out <folder>]`,
  flags: () => ({ '--style': styleHelp(), '--out': FLAG_HELP.out }),
  parse([video], flags) {
    if (video === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    if (!flags.has('--style')) throw new UserError(`compare needs --style: ${styleHelp()}`, 1)
    let isFile = false
    try { isFile = statSync(video).isFile() } catch { /* told below */ }
    if (!isFile) throw new UserError(`I cannot read the video ${video}. Check the path.`, 1)
    return { video, style: styleFrom(flags), outDir: flags.has('--out') ? outDirFrom(flags) : 'out', writeReport: flags.has('--out') }
  },
  async run({ video, style }, env) {
    const measures = await env.outputFolder('out').withWorkFolder((work) => measureVideo(video, work, env))
    const comparison = compare(measures, style)
    return { comparison, text: compareText(basename(video), style.id, comparison) }
  },
  format: ({ text }) => text,
}
