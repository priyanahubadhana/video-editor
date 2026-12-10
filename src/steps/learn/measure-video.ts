import { basename } from 'node:path'
import type { SilenceOptions } from '../../adapters/ffmpeg.ts'
import type { WorkFolder } from '../../adapters/output-folder.ts'
import { pausesAtCuts } from '../../domain/cut-pauses.ts'
import type { VideoMeasures } from '../../domain/learn-style.ts'
import { punchIn } from '../../domain/punch-in.ts'
import { markFillers } from '../../domain/words.ts'
import type { StepEnv } from '../step.ts'

/** A change from one frame to the next scoring over this (scdet, 0 to 100) is a shot change: a 6% punch-in on a still picture scores about 2.5, a caption changing about 1.6. */
export const SHOT_CHANGE_SCORE = 2

/** What counts as a pause: under the editor's own noise floor, and long enough to hear (a kept punchy pause is about 0.12 s). */
const PAUSE: SilenceOptions = { noiseDb: -35, minSilence: 0.05 }

/** How wide the frames compared at a cut are, pixels: enough to see a 1% zoom, small enough to compare quickly. */
const FRAME_WIDTH = 160

/** Measures one reference video (only reading it): pauses kept at cuts, shot changes, punch-in at each, words heard and loudness. */
export async function measureVideo(clip: string, work: WorkFolder, { ffmpeg, transcriber, signal }: StepEnv): Promise<VideoMeasures> {
  const info = ffmpeg.probe(clip)
  const cuts = ffmpeg.shotChanges(clip, SHOT_CHANGE_SCORE)
  const size = ffmpeg.videoSize(clip)
  const frameSize = { width: FRAME_WIDTH, height: Math.max(1, Math.round((FRAME_WIDTH * size.height) / size.width)) }
  // the last frame before the cut and the first one after it (a seek lands on the first frame at or after the time asked)
  const punches = cuts.flatMap((cut) => {
    const strength = punchIn(ffmpeg.greyFrame(clip, Math.max(0, cut - 1.5 / info.fps), frameSize), ffmpeg.greyFrame(clip, Math.max(0, cut - 0.5 / info.fps), frameSize))
    return strength === undefined ? [] : [strength]
  })
  const measures = { name: basename(clip), seconds: info.seconds, shotChanges: cuts.length, punches }
  if (!ffmpeg.hasAudio(clip)) return { ...measures, cutPauses: [] }

  const cutPauses = pausesAtCuts(ffmpeg.detectSilence(clip, PAUSE, info), cuts, info)
  const wav = work.path(`audio-${basename(clip)}.wav`)
  await ffmpeg.extractAudio(clip, wav, signal)
  const words = markFillers(await transcriber.transcribe(wav, signal)).filter((word) => word.filler !== true).length
  return { ...measures, cutPauses, words, lufs: ffmpeg.loudness(clip) }
}
