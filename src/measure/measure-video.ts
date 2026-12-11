import { basename } from 'node:path'
import type { Ffmpeg, SilenceOptions } from '../adapters/ffmpeg.ts'
import type { WorkFolder } from '../adapters/output-folder.ts'
import type { Transcriber } from '../adapters/whisper.ts'
import { pausesAtCuts } from '../domain/cut-pauses.ts'
import { readCaption, readCaptions, type CaptionReading, type FrameCaption } from '../domain/caption-frames.ts'
import { readJoin } from '../domain/punch-in.ts'
import { DISK_FULL, SetupError } from '../domain/user-error.ts'
import type { VideoSize } from '../domain/video-size.ts'
import { markFillers } from '../domain/words.ts'
import type { Absence, VideoMeasures } from './video-measures.ts'

/** The tools measuring uses: ffmpeg for the picture and sound, the transcriber for the words, and the stop signal (Ctrl+C). */
export interface MeasureTools {
  readonly ffmpeg: Ffmpeg
  readonly transcriber: Transcriber
  readonly signal?: AbortSignal
}

/**
 * A change from one frame to the next scoring over this (scdet, 0 to 100) may be a join. Low on purpose: a 3% punch-in on a smooth picture scores
 * about 1.2 (a 6% one on a busy still about 2.5), so each one found is then checked (readJoin) and most movement is dropped there.
 */
export const POSSIBLE_JOIN_SCORE = 0.3

/** What counts as a pause: under the editor's own noise floor, and long enough to hear (a kept punchy pause is about 0.12 s). */
const PAUSE: SilenceOptions = { noiseDb: -35, minSilence: 0.05 }

/** How wide the frames compared at a join are, pixels: enough to see a 1% zoom, small enough to compare quickly. */
const FRAME_WIDTH = 160

/**
 * The shortest side, pixels, of a video small captions can still be told apart in (360p, the smallest common upload): only in one at least this big
 * is "no caption box in any frame" taken as no captions; in a smaller one they may just be too small to see.
 */
const SMALLEST_TO_SEE_CAPTIONS = 360

/** Captions are looked for in this many frames a second, read this many pixels high, this many seconds of video at a time (so memory stays small). */
const CAPTION_SAMPLING = { fps: 2, height: 540, maxWidth: 1920, stretch: 10 } as const

/**
 * The captions (or titles) of a video, from its frames sampled a stretch at a time and each read as soon as it arrives;
 * `boxSeen` is false when not one sampled frame showed a caption box (a video seen to have no captions, not one whose few boxes were too unsure to read).
 */
async function measureCaptions(ffmpeg: Ffmpeg, clip: string, seconds: number, size: VideoSize, signal: AbortSignal | undefined): Promise<{ readonly reading: CaptionReading; readonly boxSeen: boolean }> {
  const { fps, stretch } = CAPTION_SAMPLING
  // a very wide picture is read narrower (and so less high), so one frame never takes more than about 1920 x 540 x 3 bytes
  const height = Math.min(CAPTION_SAMPLING.height, (CAPTION_SAMPLING.maxWidth * size.height) / size.width)
  const even = (value: number): number => 2 * Math.max(1, Math.round(value / 2))
  const frameSize = { width: even((height * size.width) / size.height), height: even(height) }
  const seen: (FrameCaption | undefined)[] = []
  for (let from = 0; from < seconds; from += stretch) {
    await heardStop(signal)
    for (const frame of await ffmpeg.colourFrames(clip, { from, seconds: stretch, fps }, frameSize, signal)) seen.push(readCaption(frame))
  }
  return { reading: readCaptions(seen, frameSize, 1 / fps), boxSeen: seen.some((frame) => frame !== undefined) }
}

/** Lets a stop that came in (Ctrl+C) be heard, and throws it, before each of a long run of frame reads (a fake ffmpeg in a test may answer at once, never giving the loop a turn). */
async function heardStop(signal: AbortSignal | undefined): Promise<void> {
  await new Promise<void>((resume) => { setImmediate(resume) })
  signal?.throwIfAborted()
}

/** No talking-head video is wider or taller than this many times the other side (32:9 is 3.6); past it, reading frames would only waste memory. */
const MOST_STRETCHED = 4

/** A video that is a readable file but not one to measure; `reason` says why in plain words, for the report. */
export class UnusableVideo extends Error {
  readonly reason: string
  constructor(reason: string) { super(reason); this.reason = reason }
}

/** Why a video that could not be measured is skipped, when nothing more is known. */
export const UNREADABLE = 'not a video I can read: it may be broken or still downloading'

/**
 * Why measuring one video failed, in plain words, when the fault is that video's and the next one may still be measured.
 * Throws instead when going on would only fail again or must not happen: a stop (the signal's own error), or a SetupError (a tool missing, the disk full).
 */
export function skipReason(error: unknown, signal: AbortSignal | undefined): string {
  signal?.throwIfAborted()
  if (error instanceof SetupError) throw error
  // the system's own error codes (ENOSPC, EIO, EMFILE...) come from our work files, never from the video: ffmpeg reads that
  const code = error instanceof Error && 'code' in error && typeof error.code === 'string' && /^E[A-Z]+$/.test(error.code) ? error.code : undefined
  if (code !== undefined) {
    throw new SetupError(code === 'ENOSPC'
      ? DISK_FULL
      : `The computer could not read or write a work file (${code}). Check the disk and run it again.`, error instanceof Error ? error.message : '')
  }
  return error instanceof UnusableVideo ? error.reason : UNREADABLE
}

/** Measures one video (only reading it): the joins (new shots, and punch-ins in pauses), the pause kept at each, the punch-in at each, the caption look, the picture's look, words heard and loudness. */
export async function measureVideo(clip: string, work: WorkFolder, { ffmpeg, transcriber, signal }: MeasureTools): Promise<VideoMeasures> {
  const info = ffmpeg.probe(clip)
  const size = ffmpeg.videoSize(clip)
  if (Math.max(size.width / size.height, size.height / size.width) > MOST_STRETCHED) {
    throw new UnusableVideo(`its picture is ${size.width} x ${size.height}, too wide or too tall for a video to learn from`)
  }
  const audio = ffmpeg.hasAudio(clip)
  const silences = audio ? await ffmpeg.detectSilence(clip, PAUSE, info, signal) : []
  const frameSize = { width: FRAME_WIDTH, height: Math.max(1, Math.round((FRAME_WIDTH * size.height) / size.width)) }
  const frame = 1 / info.fps
  // without sound there are no pauses to tell joins by, so every possible join is checked
  const inPause = (time: number): boolean => !audio || silences.some((silence) => time >= silence.start - frame && time <= silence.end + frame)
  // the last frame before the change and the first one after it (a seek lands on the first frame at or after the time asked)
  const joins: { readonly time: number; readonly punch: number | undefined }[] = []
  for (const time of await ffmpeg.shotChanges(clip, POSSIBLE_JOIN_SCORE, signal)) {
    await heardStop(signal)
    const before = await ffmpeg.greyFrame(clip, Math.max(0, time - 1.5 * frame), frameSize, signal)
    const join = readJoin(before, await ffmpeg.greyFrame(clip, Math.max(0, time - 0.5 * frame), frameSize, signal), inPause(time))
    if (join !== undefined) joins.push({ time, ...join })
  }
  const joinTimes = joins.map((join) => join.time)
  const punches = joins.flatMap((join) => (join.punch === undefined ? [] : [join.punch]))
  const { reading, boxSeen } = await measureCaptions(ffmpeg, clip, info.seconds, size, signal)
  await heardStop(signal)
  const look = await ffmpeg.pictureLook(clip, signal)
  // joins seen, none of them a punch-in: the video does not zoom (with no join at all, there was nothing to tell by)
  const absent: Absence[] = [...(boxSeen || Math.min(size.width, size.height) < SMALLEST_TO_SEE_CAPTIONS ? [] : ['captions' as const]), ...(joins.length > 0 && punches.length === 0 ? ['zoom' as const] : [])]
  const measures = {
    name: basename(clip), seconds: info.seconds, shotChanges: joinTimes.length, punches,
    ...(reading.kind === 'captions' ? { captions: reading.captions } : {}), ...(reading.kind === 'titles' ? { titles: true } : {}),
    ...(look === undefined ? {} : { look }),
    ...(absent.length === 0 ? {} : { absent }),
  }
  if (!audio) return { ...measures, cutPauses: [] }

  const cutPauses = pausesAtCuts(silences, joinTimes, info)
  const wavName = `audio-${basename(clip)}.wav`
  const wav = work.path(wavName)
  let heard
  try {
    await ffmpeg.extractAudio(clip, wav, signal)
    heard = await transcriber.transcribe(wav, signal)
  } finally {
    // an hour of sound is about 115 MB: never keep one past its video
    work.remove(wavName)
  }
  const words = markFillers(heard).filter((word) => word.filler !== true).length
  return { ...measures, cutPauses, words, lufs: await ffmpeg.loudness(clip, signal) }
}
