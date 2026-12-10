import { basename } from 'node:path'
import type { SilenceOptions } from '../../adapters/ffmpeg.ts'
import type { WorkFolder } from '../../adapters/output-folder.ts'
import { pausesAtCuts } from '../../domain/cut-pauses.ts'
import type { VideoMeasures } from '../../domain/learn-style.ts'
import { readJoin } from '../../domain/punch-in.ts'
import { markFillers } from '../../domain/words.ts'
import type { StepEnv } from '../step.ts'

/**
 * A change from one frame to the next scoring over this (scdet, 0 to 100) may be a join. Low on purpose: a 3% punch-in on a smooth picture scores
 * about 1.2 (a 6% one on a busy still about 2.5), so each one found is then checked (readJoin) and most movement is dropped there.
 */
export const POSSIBLE_JOIN_SCORE = 0.3

/** What counts as a pause: under the editor's own noise floor, and long enough to hear (a kept punchy pause is about 0.12 s). */
const PAUSE: SilenceOptions = { noiseDb: -35, minSilence: 0.05 }

/** How wide the frames compared at a cut are, pixels: enough to see a 1% zoom, small enough to compare quickly. */
const FRAME_WIDTH = 160

/** Measures one reference video (only reading it): the joins (new shots, and punch-ins in pauses), the pause kept at each, the punch-in at each, words heard and loudness. */
export async function measureVideo(clip: string, work: WorkFolder, { ffmpeg, transcriber, signal }: StepEnv): Promise<VideoMeasures> {
  const info = ffmpeg.probe(clip)
  const audio = ffmpeg.hasAudio(clip)
  const silences = audio ? ffmpeg.detectSilence(clip, PAUSE, info) : []
  const size = ffmpeg.videoSize(clip)
  const frameSize = { width: FRAME_WIDTH, height: Math.max(1, Math.round((FRAME_WIDTH * size.height) / size.width)) }
  const frame = 1 / info.fps
  // without sound there are no pauses to tell joins by, so every possible join is checked
  const inPause = (time: number): boolean => !audio || silences.some((silence) => time >= silence.start - frame && time <= silence.end + frame)
  // the last frame before the change and the first one after it (a seek lands on the first frame at or after the time asked)
  const joins = ffmpeg.shotChanges(clip, POSSIBLE_JOIN_SCORE).flatMap((time) => {
    const join = readJoin(ffmpeg.greyFrame(clip, Math.max(0, time - 1.5 * frame), frameSize), ffmpeg.greyFrame(clip, Math.max(0, time - 0.5 * frame), frameSize), inPause(time))
    return join === undefined ? [] : [{ time, ...join }]
  })
  const cuts = joins.map((join) => join.time)
  const punches = joins.flatMap((join) => (join.punch === undefined ? [] : [join.punch]))
  const measures = { name: basename(clip), seconds: info.seconds, shotChanges: cuts.length, punches }
  if (!audio) return { ...measures, cutPauses: [] }

  const cutPauses = pausesAtCuts(silences, cuts, info)
  const wav = work.path(`audio-${basename(clip)}.wav`)
  await ffmpeg.extractAudio(clip, wav, signal)
  const words = markFillers(await transcriber.transcribe(wav, signal)).filter((word) => word.filler !== true).length
  return { ...measures, cutPauses, words, lufs: ffmpeg.loudness(clip) }
}
