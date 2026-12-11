import { statSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { compare, compareMarkdown, compareText, type Comparison } from '../../domain/compare-style.ts'
import type { Style } from '../../domain/style.ts'
import { UserError } from '../../domain/user-error.ts'
import { FLAG_HELP, outDirFrom, styleFrom, styleHelp, styleUsage } from '../flags.ts'
import type { Step } from '../step.ts'
import { UNREADABLE, measureVideo, skipReason } from '../../measure/measure-video.ts'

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
  async run({ video, style, outDir, writeReport }, env) {
    const output = env.outputFolder(outDir)
    // refused before any measuring, so a wrong --out costs nothing
    if (writeReport) output.assertWritable()
    const measures = await output.withWorkFolder(async (work) => {
      try { return await measureVideo(video, work, env) } catch (error) {
        // a stop, a missing tool or a full disk is not a broken video: those are thrown on
        const reason = skipReason(error, env.signal)
        throw new UserError(reason === UNREADABLE ? `${basename(video)} is ${UNREADABLE}.` : `${basename(video)} cannot be compared: ${reason}.`, 1)
      }
    })
    const comparison = compare(measures, style)
    const text = compareText(basename(video), style.id, comparison)
    if (!writeReport) return { comparison, text }
    const made = await output.produce({ base: basename(video, extname(video)), step: 'compare', artifacts: ['md'] }, async (partials) => {
      partials.writeText('md', compareMarkdown(basename(video), style.id, comparison))
      return comparison
    })
    return { comparison, text, reportPath: made.files.md }
  },
  format: ({ text, reportPath }) => (reportPath === undefined ? text : `${text}\n\nReport: ${reportPath}`),
}
