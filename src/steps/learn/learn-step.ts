import { basename } from 'node:path'
import { readVideoFolder } from '../../adapters/video-folder.ts'
import { learnStyle, type LearnedPreset } from '../../domain/learn-style.ts'
import type { SkippedVideo, VideoMeasures } from '../../measure/video-measures.ts'
import { STYLES, STYLE_PRESET_VERSION, parseStyle } from '../../domain/style.ts'
import { UserError } from '../../domain/user-error.ts'
import type { Step, StepEnv } from '../step.ts'
import { FLAG_HELP, outDirFrom } from '../flags.ts'
import { measureVideo, skipReason } from '../../measure/measure-video.ts'

/** What the owner asked for, already checked: the reference videos (only read), the style's name and where its files go. */
export interface LearnArgs {
  readonly folder: string
  readonly videos: readonly string[]
  /** Video-named entries that cannot be read (a broken link); present only when there are some. */
  readonly skipped?: readonly SkippedVideo[]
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

/** A style name from a folder name: lower case, each run of other characters one dash ("Ali Like" is ali-like). */
const nameFrom = (folder: string): string => basename(folder).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)

/** The name when a preset may carry it as its id (the preset's own rule decides); otherwise a UserError (exit 1) asking for --name. */
function checkedName(name: string): string {
  try { parseStyle(JSON.stringify({ id: name, version: STYLE_PRESET_VERSION }), '--name') } catch (error) {
    if (!(error instanceof UserError)) throw error
    throw new UserError(`"${name}" cannot name a style: use --name with lower-case letters, digits and dashes, not ${[...STYLES.keys()].join(', ')} (those are built in), for example --name ali-like`, 1)
  }
  return name
}

/** Measuring takes between these shares of the videos' own length (a 1080p clip near the low end, 4K near the high one). */
const MEASURING_SPEED = { fastest: 0.25, slowest: 1 } as const

/** A video's length for the estimate: 0 when it cannot be probed (measuring will say why). */
function lengthOf(video: string, { ffmpeg }: StepEnv): number {
  try { return ffmpeg.probe(video).seconds } catch { return 0 }
}

/** The line that says, before measuring, roughly how long it will take. Pure. */
export function timeEstimate(count: number, seconds: number): string {
  const minutes = (value: number): number => Math.max(1, Math.round(value / 60))
  const span = (low: number, high: number): string => (high >= 90 * 60
    ? `${Math.round(low / 360) / 10} to ${Math.round(high / 360) / 10} h`
    : `${minutes(low)} to ${minutes(high)} min`)
  // under a minute, a whole minute would be up to twice too much: say the seconds
  const length = seconds < 59.5 ? `${Math.round(seconds)} s` : `${minutes(seconds)} min`
  const what = `${count} ${count === 1 ? 'video' : 'videos'}, ${length} of video to measure`
  const high = seconds * MEASURING_SPEED.slowest
  return high < 60 ? `${what}: this takes under a minute.` : `${what}: this takes roughly ${span(seconds * MEASURING_SPEED.fastest, high)}.`
}

/** The learn step: measures every video in a folder and writes a style preset and a plain-words report. */
export const learnStep: Step<LearnArgs, LearnResult> = {
  positionals: 1,
  usage: () => 'learn <folder of videos> [--name <style name>] [--out <folder>]',
  flags: () => ({ '--name': '--name needs a style name, for example --name ali-like', '--out': FLAG_HELP.out }),
  parse([folder], flags) {
    if (folder === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    const name = flags.get('--name') ?? nameFrom(folder)
    const { videos, skipped } = readVideoFolder(folder)
    return { folder, videos, ...(skipped.length === 0 ? {} : { skipped }), name: checkedName(name), outDir: flags.has('--out') ? outDirFrom(flags) : folder }
  },
  async run({ folder, videos, skipped = [], name, outDir }, env) {
    const say = env.log ?? (() => {})
    const output = env.outputFolder(outDir)
    // refused before any measuring, so a wrong --out costs nothing
    output.assertWritable()
    // and so is a missing Whisper, before hours of measuring
    await env.transcriber.check?.(env.signal)
    const toMeasure = videos.filter((video) => env.measureCache?.read(video) === undefined)
    if (toMeasure.length > 0) say(timeEstimate(toMeasure.length, toMeasure.reduce((sum, video) => sum + lengthOf(video, env), 0)))
    const unreadable: SkippedVideo[] = []
    const measures = await output.withWorkFolder(async (work) => {
      const measured: VideoMeasures[] = []
      for (const [i, video] of videos.entries()) {
        say(`Measuring ${i + 1} of ${videos.length}: ${basename(video)}`)
        try {
          const kept = env.measureCache?.read(video)
          const measures = kept ?? await measureVideo(video, work, env)
          if (kept === undefined) env.measureCache?.write(video, measures)
          measured.push(measures)
        } catch (error) {
          // a stop, a missing tool or a full disk is not a broken video: those are thrown on
          const reason = skipReason(error, env.signal)
          say(`Skipping ${basename(video)}: ${reason}`)
          unreadable.push({ name: basename(video), reason })
        }
        env.signal?.throwIfAborted()
      }
      return measured
    })
    if (measures.length === 0) {
      const which = videos.length === 1 ? `The one video in ${folder} could not be read` : `None of the ${videos.length} videos in ${folder} could be read`
      throw new UserError(`${which} (${unreadable.map((video) => video.name).join(', ')}): ${videos.length === 1 ? 'it' : 'they'} may be broken or still downloading, so nothing was learned.`, 1)
    }
    const { preset, report } = learnStyle(name, measures, [...skipped, ...unreadable])
    const made = await output.produce({ base: name, step: 'style', artifacts: ['md'] }, async (partials) => {
      partials.writeText('md', report)
      return preset
    })
    return { presetPath: made.dataPath, reportPath: made.files.md, preset, videoCount: measures.length }
  },
  format: ({ presetPath, reportPath, preset, videoCount }) =>
    `Learned "${preset.id}" from ${videoCount} ${videoCount === 1 ? 'video' : 'videos'}: ${presetPath} (report: ${reportPath}). Use it with: edit <clip> --style ${presetPath}`,
}
