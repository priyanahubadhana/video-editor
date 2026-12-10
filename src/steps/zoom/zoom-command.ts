import { trimmedIf } from '../../domain/video-size.ts'
import { existsSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { TRIMMED_NOTE } from '../../domain/video-size.ts'
import type { Stage, StepEnv } from '../step.ts'
import { readUserFile } from '../../adapters/user-file.ts'
import { UserError } from '../../domain/user-error.ts'
import { parseCutList, type CutList } from '../../domain/cut-list.ts'
import { frameAt, framesOfParts } from '../../render/join-frames.ts'
import { zoomFilter } from '../../render/zoom-filter.ts'
import { planZoom, type Focus, type ZoomPlan } from '../../domain/zoom-plan.ts'
import { DEFAULT_STYLE, STYLES } from '../../domain/style.ts'


/** How to zoom, and where to put the result. */
export interface ZoomOptions {
  readonly outDir: string
  /** The cut list to read; when absent, the one saved next to the video. */
  readonly cutList?: string
  /** How far to zoom (1.12 = 12% closer); when absent, the one saved in the cut list, or for an older list the one its built-in style calls for (the default style's for any other). */
  readonly strength?: number
  readonly focus: Focus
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
export async function runZoom(video: string, { outDir, cutList, strength, focus }: ZoomOptions, { ffmpeg, outputFolder, signal }: StepEnv): Promise<ZoomResult> {
  const output = outputFolder(outDir)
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
  const plan = planZoom(list.parts, { strength: strength ?? list.zoomStrength ?? (STYLES.get(list.style) ?? DEFAULT_STYLE).zoom.strength, focus })

  const made = await output.produce({ base: basename(video, extname(video)), step: 'zoom', artifacts: ['mp4'] }, async (partials) => {
    await ffmpeg.reencode(video, [zoomFilter(plan, info.fps)], partials.partialPath('mp4'), signal)
    return { source: resolve(video), cutList: resolve(listPath), fps: info.fps, ...plan } satisfies ZoomFile
  })
  return { plan, videoPath: made.files.mp4, planPath: made.dataPath, ...trimmedIf(ffmpeg.videoSize(video)) }
}

/** The zoom's one line: how many stretches zoom in, and where the files are. */
export const formatZoom = ({ plan, videoPath, planPath, trimmed }: ZoomResult): string => `Zoomed in on ${plan.stretches.filter((stretch) => stretch.to > 1).length} stretches: ${videoPath} (plan: ${planPath})${trimmed === true ? `, ${TRIMMED_NOTE}` : ''}`

/** The zoom as a stage of `edit`. */
export const zoomStage: Stage<ZoomOptions, ZoomResult> = { name: 'zoom', run: runZoom, format: formatZoom, report: formatZoom }
