import { basename, extname } from 'node:path'
import { UserError } from '../../domain/user-error.ts'
import type { Fix } from '../../domain/fixes.ts'
import { DEFAULT_FOCUS } from '../../domain/zoom-plan.ts'
import type { Style } from '../../domain/style.ts'
import type { Stage, Step, StepEnv } from '../step.ts'
import { FLAG_HELP, outDirFrom, styleFrom, styleHelp, styleUsage, wordsAndFixesFrom } from '../flags.ts'
import { captionStage } from '../caption/caption-command.ts'
import { cutStage } from '../cut/cut-command.ts'
import { cutSettingsOf } from '../cut/settings.ts'
import { checkThumb, thumbStage } from '../thumb/thumb-command.ts'
import { TITLE_HELP, titleFrom } from '../thumb/thumb-step.ts'
import { zoomStage } from '../zoom/zoom-command.ts'

/** What the owner asked for, already checked. */
export interface EditArgs {
  readonly clip: string
  readonly outDir: string
  readonly style: Style
  readonly extraWords?: readonly string[]
  readonly fixes?: readonly Fix[]
  /** Also make the thumbnails (thumb's three variants and check picture) from the finished video. */
  readonly thumbnails: boolean
  /** The thumbnails' title words, already checked (absent: the transcript's main words). */
  readonly title?: string
}

/** What a finished edit made: the one file to hand to the owner, and the video each stage made, in order. */
export interface EditResult {
  readonly editedPath: string
  readonly stageVideos: readonly string[]
}

/** A stage with its options already chosen: all `edit` needs is the video to start from. */
interface BoundStage {
  readonly name: string
  run(video: string, env: StepEnv): Promise<{ readonly videoPath: string; readonly report: string }>
}

function bind<Options, Result extends { readonly videoPath: string }>(stage: Stage<Options, Result>, options: Options): BoundStage {
  return {
    name: stage.name,
    async run(video, env) {
      const result = await stage.run(video, options, env)
      return { videoPath: result.videoPath, report: stage.report(result) }
    },
  }
}

/**
 * The stages of an edit, in order: cut, then zoom, then caption (so the captions are never zoomed); no caption stage for a style with no captions.
 * Each finds what it needs next to the video before it (the zoom reads the cut list saved beside the cut video).
 */
function stagesFor({ outDir, style, extraWords, fixes }: EditArgs): readonly BoundStage[] {
  return [
    bind(cutStage, { settings: cutSettingsOf(style), outDir }),
    bind(zoomStage, { outDir, focus: DEFAULT_FOCUS, strength: style.zoom.strength }),
    ...(style.noCaptions === true ? [] : [
      bind(captionStage, { outDir, look: style.caption, terms: style.terms, ...(extraWords === undefined ? {} : { extraWords }), ...(fixes === undefined ? {} : { fixes }) }),
    ]),
  ]
}

/** The edit step: runs the stages in turn, each on the video the one before made, telling each as it starts and ends, then names the finished file. */
export const editStep: Step<EditArgs, EditResult> = {
  positionals: 1,
  usage: () => `edit <raw clip> [${styleUsage()}] [--out <folder>] [--words <words.txt>] [--fix <fixes.txt>] [--thumbnails [--title "..."]]`,
  flags: () => ({
    '--style': styleHelp(),
    '--out': FLAG_HELP.out,
    '--words': FLAG_HELP.words,
    '--fix': FLAG_HELP.fix,
    '--title': TITLE_HELP,
  }),
  switches: () => ({ '--thumbnails': 'also makes three thumbnails from the finished video' }),
  parse([clip], flags) {
    if (clip === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    const style = styleFrom(flags)
    if (style.noCaptions === true) for (const flag of ['--words', '--fix']) {
      if (flags.has(flag)) throw new UserError(`${flag} does nothing with the style ${style.id}: it has no captions. Leave ${flag} out, or pick a style with captions.`, 1)
    }
    if (flags.has('--title') && !flags.has('--thumbnails')) throw new UserError('--title is the thumbnails\' title, so it does nothing without --thumbnails. Add --thumbnails, or leave --title out.', 1)
    return { clip, outDir: outDirFrom(flags), style, thumbnails: flags.has('--thumbnails'), ...titleFrom(flags), ...wordsAndFixesFrom(flags) }
  },
  async run(args, env) {
    const say = env.log ?? (() => {})
    const stages = stagesFor(args)
    // a machine that cannot make thumbnails is told now, not after the whole edit
    if (args.thumbnails) await checkThumb(env)
    const stageVideos: string[] = []
    let video = args.clip
    for (const [i, stage] of stages.entries()) {
      say(`Step ${i + 1} of ${stages.length}: ${stage.name}`)
      const made = await stage.run(video, env)
      say(made.report)
      env.signal?.throwIfAborted()
      video = made.videoPath
      stageVideos.push(video)
    }
    const edited = await env.outputFolder(args.outDir).produce({ base: basename(args.clip, extname(args.clip)), step: 'edited', artifacts: ['mp4'] }, async (partials) => {
      partials.linkOrCopy('mp4', video)
      // the label says what the finished video is: only a style with captions makes a captioned one
      return args.style.noCaptions === true ? { source: args.clip, zoomed: video } : { source: args.clip, captioned: video }
    })
    if (args.thumbnails) {
      // after the finished file is made, so a thumbnail problem never costs the edit
      say('Thumbnails')
      try {
        say(thumbStage.report(await thumbStage.run(edited.files.mp4, { outDir: args.outDir, ...(args.title === undefined ? {} : { title: args.title }) }, env)))
      } catch (error) {
        // the failure is printed after this, so the owner still learns where the finished video is
        say(`Finished: ${edited.files.mp4} (the thumbnails were not made)`)
        throw error
      }
    }
    return { editedPath: edited.files.mp4, stageVideos }
  },
  format: ({ editedPath }) => `Finished: ${editedPath}`,
}
