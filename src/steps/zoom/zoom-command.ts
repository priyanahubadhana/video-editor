import { basename, dirname, extname, join, resolve } from 'node:path'
import type { Ffmpeg } from '../../adapters/ffmpeg.ts'
import type { OutputFolder } from '../../adapters/output-folder.ts'
import { readUserFile } from '../../adapters/user-file.ts'
import { UserError } from '../../domain/user-error.ts'
import { parseCutList } from '../../domain/cut-list.ts'
import { planZoom, ZOOM_STRENGTHS, type Focus, type ZoomPlan } from '../../domain/zoom-plan.ts'

/** The strength for a cut list whose style is not one of the built-in ones. */
const DEFAULT_STRENGTH = 1.12

export interface ZoomRequest {
  readonly video: string
  /** The cut list to read; when absent, the one saved next to the video. */
  readonly cutList?: string
  /** How far to zoom (1.12 = 12% closer); when absent, the one the cut list's style calls for. */
  readonly strength?: number
  readonly focus: Focus
  readonly output: OutputFolder
  readonly ffmpeg: Ffmpeg
  readonly signal?: AbortSignal
}

/** What a finished zoom run saved in `<name>.zoom.json`: where it came from, and the plan. */
export interface ZoomFile extends ZoomPlan { readonly source: string; readonly cutList: string }

export interface ZoomResult {
  readonly plan: ZoomPlan
  readonly videoPath: string
  readonly planPath: string
}

/** Where the cut step saved the list for `video`: the same name with `.json` in place of the video's extension (talk.cut.mp4 -> talk.cut.json). */
const listNextTo = (video: string): string => join(dirname(video), `${basename(video, extname(video))}.json`)

/** Zooms into the cut video at each join, writes <name>.zoom.mp4 and .zoom.json into the output folder, returns what was made. */
export async function runZoom({ video, cutList, strength, focus, output, ffmpeg, signal }: ZoomRequest): Promise<ZoomResult> {
  output.assertWritable()
  const listPath = cutList ?? listNextTo(video)
  const list = parseCutList(readUserFile(listPath, '--cut-list'))
  const info = ffmpeg.probe(video)
  if (Math.abs(info.seconds - list.outputSeconds) > 1 / info.fps) {
    throw new UserError(`${video} is ${info.seconds} s long, but its cut list ${listPath} adds up to ${list.outputSeconds} s. Is this the video that list was made for? Use --cut-list to name the right one.`, 1)
  }
  const plan = planZoom(list.parts, { strength: strength ?? ZOOM_STRENGTHS.get(list.style) ?? DEFAULT_STRENGTH, focus })

  const claim = output.claim(basename(video, extname(video)), 'zoom', ['mp4'])
  try {
    await ffmpeg.zoom(video, plan, claim.partialPath('mp4'), signal)
  } catch (error) {
    claim.abandon()
    throw error
  }
  const files = claim.commit({ source: resolve(video), cutList: resolve(listPath), ...plan } satisfies ZoomFile)
  const videoPath = files.artifacts['mp4']
  if (videoPath === undefined) throw new Error('The render finished but left no video to commit')
  return { plan, videoPath, planPath: files.jsonPath }
}
