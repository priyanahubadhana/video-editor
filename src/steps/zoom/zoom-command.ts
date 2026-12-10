import { trimmedIf } from '../../domain/video-size.ts'
import { existsSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import type { Ffmpeg } from '../../adapters/ffmpeg.ts'
import type { OutputFolder } from '../../adapters/output-folder.ts'
import { readUserFile } from '../../adapters/user-file.ts'
import { UserError } from '../../domain/user-error.ts'
import { parseCutList, type CutList } from '../../domain/cut-list.ts'
import { frameAt, framesOfParts } from '../../render/join-frames.ts'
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

/** What a finished zoom run saved in `<name>.zoom.json`: where it came from, the video's frame rate (the plan's seconds turn into frames at it), and the plan. */
export interface ZoomFile extends ZoomPlan { readonly source: string; readonly cutList: string; readonly fps: number }

export interface ZoomResult {
  /** True when the picture had an odd width or height and was trimmed by one pixel to render. */
  readonly trimmed?: boolean
  readonly plan: ZoomPlan
  readonly videoPath: string
  readonly planPath: string
}

/** Where the cut step saved the list for `video`: `<name>.json` (talk.cut.mp4 -> talk.cut.json), or `<name>.cut.json` next to a video that was renamed (my-edit.mp4 -> my-edit.cut.json). When neither is there, the first, so the error names it. */
function listNextTo(video: string): string {
  const base = join(dirname(video), basename(video, extname(video)))
  return [`${base}.json`, `${base}.cut.json`].find((path) => existsSync(path)) ?? `${base}.json`
}

/** Reads and checks a saved cut list; a file that is not one is the owner's mistake (exit 1), not a crash. */
function readCutList(path: string): CutList {
  const text = readUserFile(path, '--cut-list', 'cut list')
  try { return parseCutList(text) } catch (error) {
    throw new UserError(`${path} is not a cut list: ${error instanceof Error ? error.message : String(error)}. Use --cut-list to name the .cut.json the cut step saved.`, 1)
  }
}

/** Zooms into the cut video at each join, writes <name>.zoom.mp4 and .zoom.json into the output folder, returns what was made. */
export async function runZoom({ video, cutList, strength, focus, output, ffmpeg, signal }: ZoomRequest): Promise<ZoomResult> {
  output.assertWritable()
  const listPath = cutList ?? listNextTo(video)
  const list = readCutList(listPath)
  const info = ffmpeg.probe(video)
  // the parts decide where the zooms land, so they, not the stored total, must add up to the video: to within one frame, counted the way the cut renderer counts
  const lengths = list.parts.map((part) => part.end - part.start)
  if (Math.abs(frameAt(info.seconds, info.fps) - framesOfParts(lengths, info.fps)) > 1) {
    const partsSeconds = lengths.reduce((sum, length) => sum + length, 0)
    throw new UserError(`This cut list doesn't match the video: ${video} is ${info.seconds} s long, but the parts in ${listPath} add up to ${partsSeconds} s. Is this the video that list was made for? Use --cut-list to name the right one.`, 1)
  }
  const plan = planZoom(list.parts, { strength: strength ?? ZOOM_STRENGTHS.get(list.style) ?? DEFAULT_STRENGTH, focus })

  const claim = output.claim(basename(video, extname(video)), 'zoom', ['mp4'])
  try {
    await ffmpeg.zoom(video, plan, claim.partialPath('mp4'), signal)
  } catch (error) {
    claim.abandon()
    throw error
  }
  const files = claim.commit({ source: resolve(video), cutList: resolve(listPath), fps: info.fps, ...plan } satisfies ZoomFile)
  const videoPath = files.artifacts['mp4']
  if (videoPath === undefined) throw new Error('The render finished but left no video to commit')
  return { plan, videoPath, planPath: files.jsonPath, ...trimmedIf(ffmpeg.videoSize(video)) }
}
