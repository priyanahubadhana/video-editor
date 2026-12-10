import { basename } from 'node:path'
import { listVideos } from '../../adapters/video-folder.ts'
import { learnStyle, type LearnedPreset, type VideoMeasures } from '../../domain/learn-style.ts'
import { UserError } from '../../domain/user-error.ts'
import type { Step } from '../step.ts'
import { FLAG_HELP } from '../flags.ts'
import { measureVideo } from './measure-video.ts'

/** What the owner asked for, already checked: the reference videos (only read), the style's name and where its files go. */
export interface LearnArgs {
  readonly folder: string
  readonly videos: readonly string[]
  readonly name: string
  readonly outDir: string
}

/** What a finished learn made: the preset (for `edit --style`), the report card, and what the preset holds. */
export interface LearnResult {
  readonly presetPath: string
  readonly reportPath: string
  readonly preset: LearnedPreset
  readonly videoCount: number
}

/** The learn step: measures every video in a folder and writes a style preset and a plain-words report. */
export const learnStep: Step<LearnArgs, LearnResult> = {
  positionals: 1,
  usage: () => 'learn <folder of videos> [--name <style name>] [--out <folder>]',
  flags: () => ({ '--name': '--name needs a style name, for example --name ali-like', '--out': FLAG_HELP.out }),
  parse([folder], flags) {
    if (folder === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    return { folder, videos: listVideos(folder), name: flags.get('--name') ?? basename(folder), outDir: flags.get('--out') ?? folder }
  },
  async run({ videos, name, outDir }, env) {
    const say = env.log ?? (() => {})
    const output = env.outputFolder(outDir)
    // refused before any measuring, so a wrong --out costs nothing
    output.assertWritable()
    const measures = await output.withWorkFolder(async (work) => {
      const measured: VideoMeasures[] = []
      for (const [i, video] of videos.entries()) {
        say(`Measuring ${i + 1} of ${videos.length}: ${basename(video)}`)
        measured.push(await measureVideo(video, work, env))
        env.signal?.throwIfAborted()
      }
      return measured
    })
    const { preset, report } = learnStyle(name, measures)
    const made = await output.produce({ base: name, step: 'style', artifacts: ['md'] }, async (partials) => {
      partials.writeText('md', report)
      return preset
    })
    return { presetPath: made.dataPath, reportPath: made.files.md, preset, videoCount: videos.length }
  },
  format: ({ presetPath }) => presetPath,
}
