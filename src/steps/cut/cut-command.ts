import { basename, extname, resolve } from 'node:path'
import type { CutList } from '../../domain/cut-list.ts'
import { UserError } from '../../domain/user-error.ts'
import type { Stage, StepEnv } from '../step.ts'
import { formatCutSummary } from './cut-summary.ts'
import { trimmedIf } from '../../domain/video-size.ts'
import { JOIN_FADE_SECONDS, planRender } from '../../render/plan-render.ts'
import { planCuts } from './plan-cuts.ts'
import { snapToFrames } from './snap-to-frames.ts'
import type { CutSettings } from './settings.ts'


/** What a finished cut produced: the saved cut list, where the files are, and whether anything was removed at all. */
export interface CutResult {
  readonly list: CutList
  readonly videoPath: string
  readonly listPath: string
  /** True when less than one frame was removed (the video was re-encoded as it was). */
  readonly nothingToCut: boolean
  /** True when the picture had an odd width or height and was trimmed by one pixel to render. */
  readonly trimmed?: boolean
}

/** How to cut, and where to put the result. */
export interface CutOptions {
  readonly settings: CutSettings
  readonly outDir: string
}

/** Cuts the silences out of `clip`, writes <name>.cut.mp4 and .cut.json into the output folder, returns what was made. Aborting env.signal stops the render and gives the claimed name back. */
export async function runCut(clip: string, { settings, outDir }: CutOptions, { ffmpeg, outputFolder, signal, onProgress }: StepEnv): Promise<CutResult> {
  const output = outputFolder(outDir)
  output.assertWritable()
  const info = ffmpeg.probe(clip)
  if (!ffmpeg.hasAudio(clip)) throw new UserError(`${clip} has no audio track, so there are no pauses to cut.`, 1)
  const silences = await ffmpeg.detectSilence(clip, settings, info, signal)
  const parts = snapToFrames(planCuts(info.seconds, silences, settings), { fps: info.fps, clipSeconds: info.seconds })
  if (parts.length === 0) throw new UserError(`${clip} has only silence, so there is nothing to keep.`, 1)
  const outputSeconds = parts.reduce((sum, part) => sum + part.end - part.start, 0)

  const made = await output.produce({ base: basename(clip, extname(clip)), step: 'cut', artifacts: ['mp4'] }, async (partials) => {
    await ffmpeg.render(clip, planRender(parts, { fps: info.fps }), partials.partialPath('mp4'), { ...(signal === undefined ? {} : { signal }), ...(onProgress === undefined ? {} : { onProgress }) })
    return {
      source: resolve(clip), style: settings.style, noiseDb: settings.noiseDb,
      minSilence: settings.minSilence, padding: settings.padding, joinFadeSeconds: JOIN_FADE_SECONDS, zoomStrength: settings.zoomStrength,
      sourceSeconds: info.seconds, outputSeconds, parts,
    } satisfies CutList
  })
  return { list: made.data, videoPath: made.files.mp4, listPath: made.dataPath, nothingToCut: info.seconds - outputSeconds < 1 / info.fps, ...trimmedIf(ffmpeg.videoSize(clip)) }
}

/** The cut as a stage of `edit`. */
export const cutStage: Stage<CutOptions, CutResult> = { name: 'cut', run: runCut, format: formatCutSummary, report: (result) => `Cut: ${formatCutSummary(result)}` }
