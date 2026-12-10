import { basename, extname } from 'node:path'
import { UserError } from '../../domain/user-error.ts'
import type { Step } from '../step.ts'
import { captionStep, type CaptionArgs } from '../caption/caption-step.ts'
import type { CaptionResult } from '../caption/caption-command.ts'
import { cutStep, type CutArgs } from '../cut/cut-step.ts'
import { formatCutSummary } from '../cut/cut-summary.ts'
import type { CutResult } from '../cut/cut-command.ts'
import { zoomStep, type ZoomArgs } from '../zoom/zoom-step.ts'
import type { ZoomResult } from '../zoom/zoom-command.ts'

/** What the owner asked for, already checked: the raw clip, and each step's own checked arguments (their video is filled in as the run goes). */
export interface EditArgs {
  readonly clip: string
  readonly outDir: string
  readonly cut: CutArgs
  readonly zoom: ZoomArgs
  readonly caption: CaptionArgs
}

/** What a finished edit made: each step's result and the one file to hand to the owner. */
export interface EditResult {
  readonly cut: CutResult
  readonly zoom: ZoomResult
  readonly caption: CaptionResult
  readonly editedPath: string
}

/** Stands in for the video of a step that has not run yet; every step's own parsing needs one. */
const NOT_MADE_YET = '(made by the step before)'

/** The edit step: cut, then zoom, then caption (so the captions are never zoomed), by running each step's own parse, run and summary. */
export const editStep: Step<EditArgs, EditResult> = {
  positionals: 1,
  usage: () => 'edit <raw clip> [--style calm|normal|punchy] [--out <folder>] [--words <words.txt>] [--fix <fixes.txt>]',
  flags: () => ({
    '--style': cutStep.flags()['--style'] ?? '',
    '--out': '--out needs a folder, for example --out edits',
    '--words': captionStep.flags()['--words'] ?? '',
    '--fix': captionStep.flags()['--fix'] ?? '',
  }),
  parse([clip], flags) {
    if (clip === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    const only = (...names: string[]): Map<string, string> => new Map([...flags].filter(([name]) => names.includes(name)))
    const cut = cutStep.parse([clip], only('--style', '--out'))
    const style = cut.settings.style
    return {
      clip, outDir: cut.outDir, cut,
      zoom: zoomStep.parse([NOT_MADE_YET], new Map([['--strength', style], ['--out', cut.outDir]])),
      caption: captionStep.parse([NOT_MADE_YET], only('--out', '--words', '--fix')),
    }
  },
  async run({ clip, cut, zoom, caption }, env) {
    const say = env.log ?? (() => {})
    say('Step 1 of 3: cut')
    const cutResult = await cutStep.run(cut, env)
    say(`Cut: ${formatCutSummary(cutResult)}`)
    env.signal?.throwIfAborted()
    say('Step 2 of 3: zoom')
    const zoomResult = await zoomStep.run({ ...zoom, video: cutResult.videoPath, cutList: cutResult.listPath }, env)
    say(zoomStep.format(zoomResult))
    env.signal?.throwIfAborted()
    say('Step 3 of 3: caption')
    const captionResult = await captionStep.run({ ...caption, video: zoomResult.videoPath }, env)
    say(captionStep.format(captionResult))
    env.signal?.throwIfAborted()
    const claim = env.outputFolder(caption.outDir).claim(basename(clip, extname(clip)), 'edited', ['mp4'])
    try { claim.linkOrCopy('mp4', captionResult.videoPath) } catch (error) { claim.abandon(); throw error }
    const files = claim.commit({ source: clip, captioned: captionResult.videoPath })
    const editedPath = files.artifacts['mp4']
    if (editedPath === undefined) throw new Error('The edited video was claimed but not made')
    return { cut: cutResult, zoom: zoomResult, caption: captionResult, editedPath }
  },
  format: ({ editedPath }) => `Finished: ${editedPath}`,
}
