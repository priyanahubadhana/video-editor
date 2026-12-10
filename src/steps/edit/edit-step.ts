import { basename, extname } from 'node:path'
import { UserError } from '../../domain/user-error.ts'
import type { Fix } from '../../domain/fixes.ts'
import { DEFAULT_FOCUS, ZOOM_STRENGTHS } from '../../domain/zoom-plan.ts'
import type { Stage, Step, StepEnv } from '../step.ts'
import { FLAG_HELP, outDirFrom, wordsAndFixesFrom } from '../flags.ts'
import { captionStage } from '../caption/caption-command.ts'
import { cutStage } from '../cut/cut-command.ts'
import type { CutSettings } from '../cut/settings.ts'
import { cutStep, cutStyleNamed } from '../cut/cut-step.ts'
import { zoomStage } from '../zoom/zoom-command.ts'

/** What the owner asked for, already checked. */
export interface EditArgs {
  readonly clip: string
  readonly outDir: string
  readonly settings: CutSettings
  readonly extraWords?: readonly string[]
  readonly fixes?: readonly Fix[]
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

/** The stages of an edit, in order: cut, then zoom, then caption (so the captions are never zoomed). Each finds what it needs next to the video before it (the zoom reads the cut list saved beside the cut video). */
function stagesFor({ outDir, settings, extraWords, fixes }: EditArgs): readonly BoundStage[] {
  return [
    bind(cutStage, { settings, outDir }),
    bind(zoomStage, { outDir, focus: DEFAULT_FOCUS, ...strengthOf(settings.style) }),
    bind(captionStage, { outDir, ...(extraWords === undefined ? {} : { extraWords }), ...(fixes === undefined ? {} : { fixes }) }),
  ]
}

const strengthOf = (style: string): { readonly strength?: number } => {
  const strength = ZOOM_STRENGTHS.get(style)
  return strength === undefined ? {} : { strength }
}

/** The edit step: runs the stages in turn, each on the video the one before made, telling each as it starts and ends, then names the finished file. */
export const editStep: Step<EditArgs, EditResult> = {
  positionals: 1,
  usage: () => 'edit <raw clip> [--style calm|normal|punchy] [--out <folder>] [--words <words.txt>] [--fix <fixes.txt>]',
  flags: () => ({
    '--style': cutStep.flags()['--style'] ?? '',
    '--out': FLAG_HELP.out,
    '--words': FLAG_HELP.words,
    '--fix': FLAG_HELP.fix,
  }),
  parse([clip], flags) {
    if (clip === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    const settings = cutStyleNamed(flags.get('--style'))
    return { clip, outDir: outDirFrom(flags), settings, ...wordsAndFixesFrom(flags) }
  },
  async run(args, env) {
    const say = env.log ?? (() => {})
    const stages = stagesFor(args)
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
      return { source: args.clip, captioned: video }
    })
    return { editedPath: edited.files.mp4, stageVideos }
  },
  format: ({ editedPath }) => `Finished: ${editedPath}`,
}
