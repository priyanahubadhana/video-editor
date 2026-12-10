import { basename, extname, resolve } from 'node:path'
import type { CutList } from '../../domain/cut-list.ts'
import { UserError } from '../../domain/user-error.ts'
import type { Ffmpeg, RenderOptions } from '../../adapters/ffmpeg.ts'
import type { OutputFolder } from '../../adapters/output-folder.ts'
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

export interface CutRequest {
  readonly clip: string
  readonly output: OutputFolder
  readonly ffmpeg: Ffmpeg
  readonly settings: CutSettings
  /** Aborting stops the render and gives the claimed name back. */
  readonly signal?: AbortSignal
  readonly onProgress?: RenderOptions['onProgress']
}

/** Cuts the silences out of `clip`, writes <name>.cut.mp4 and .cut.json into the output folder, returns what was made. */
export async function runCut({ clip, output, ffmpeg, settings, signal, onProgress }: CutRequest): Promise<CutResult> {
  output.assertWritable()
  const info = ffmpeg.probe(clip)
  if (!ffmpeg.hasAudio(clip)) throw new UserError(`${clip} has no audio track, so there are no pauses to cut.`, 1)
  const silences = ffmpeg.detectSilence(clip, settings, info)
  const parts = snapToFrames(planCuts(info.seconds, silences, settings), { fps: info.fps, clipSeconds: info.seconds })
  if (parts.length === 0) throw new UserError(`${clip} has only silence, so there is nothing to keep.`, 1)
  const outputSeconds = parts.reduce((sum, part) => sum + part.end - part.start, 0)

  const made = await output.produce({ base: basename(clip, extname(clip)), step: 'cut', artifacts: ['mp4'] }, async (partials) => {
    await ffmpeg.render(clip, planRender(parts, { fps: info.fps }), partials.partialPath('mp4'), { ...(signal === undefined ? {} : { signal }), ...(onProgress === undefined ? {} : { onProgress }) })
    return {
      source: resolve(clip), style: settings.style, noiseDb: settings.noiseDb,
      minSilence: settings.minSilence, padding: settings.padding, joinFadeSeconds: JOIN_FADE_SECONDS,
      sourceSeconds: info.seconds, outputSeconds, parts,
    } satisfies CutList
  })
  return { list: made.data, videoPath: made.files.mp4, listPath: made.dataPath, nothingToCut: info.seconds - outputSeconds < 1 / info.fps, ...trimmedIf(ffmpeg.videoSize(clip)) }
}
