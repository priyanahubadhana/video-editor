// Cuts the person out of a picked frame for the thumbnail (src/domain/thumb-layout.ts places it): MediaPipe's selfie segmenter through scripts/cut-out.py.
import { writeFileSync } from 'node:fs'
import type { Box } from '../domain/frame-picker.ts'
import type { Cutout } from '../domain/thumb-layout.ts'
import { UserError } from '../domain/user-error.ts'
import { createMediaPipeHelper, inputPath } from './mediapipe-helper.ts'
import type { WorkFolder } from './output-folder.ts'

/** The frame to cut the person out of: the video, the time in seconds and the face box in shares (0 to 1) of the picture; no face: the framed fallback. */
export interface CutoutFrame {
  readonly video: string
  readonly seconds: number
  readonly face: Box | undefined
}

/** The cutout as thumb-layout takes it, and the PNG file it was saved as in the work folder. */
export interface CutoutFile extends Cutout {
  readonly path: string
}

/** The one place that cuts a person out of a frame. */
export interface CutoutMaker {
  /** The person in `frame` as a tight-cropped RGBA PNG, saved in `work` (never over another file). Throws a UserError (exit 2) when a tool is missing or fails. */
  cutOut(frame: CutoutFrame, work: WorkFolder, signal?: AbortSignal): Promise<CutoutFile>
  /** Resolves when cutOut could run (Python, MediaPipe and the model load); rejects with a SetupError saying what is missing. */
  check(signal?: AbortSignal): Promise<void>
}

/** MediaPipe through the Python helper; the interpreter (VE_PYTHON) and model file (VE_CUTOUT_MODEL) come from `env`. */
export function createCutoutMaker(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): CutoutMaker {
  const helper = createMediaPipeHelper({
    script: 'cut-out.py',
    modelEnv: 'VE_CUTOUT_MODEL',
    defaultModel: 'models/selfie_segmenter.tflite',
    missingModel: (model) => `The cutout model file is missing (${model}). Get it with: node scripts/fetch-face-model.mjs (it downloads selfie_segmenter.tflite into the models folder), or set VE_CUTOUT_MODEL to where it is.`,
    failed: 'The cutout could not cut the person out of the frame.',
  }, env, platform)
  return {
    async cutOut({ video, seconds, face }, work, signal) {
      if (face === undefined) return { path: '', href: '', width: 0, height: 0 }
      const box = face
      const png = await helper.run({
        args: [box.x, box.y, box.width, box.height].map(String),
        ffmpegArgs: frameArgs(video, seconds),
        signal,
        stopped: 'Cutting out the person was stopped before it finished.',
        unreadable: `ffmpeg could not read a frame at ${seconds} s of the video ${video}.`,
      })
      return save(png, work)
    },
    check: (signal) => helper.check(signal),
  }
}

/** ffmpeg's arguments for the one full-size frame at `seconds`, as a binary PPM on stdout. */
const frameArgs = (video: string, seconds: number): string[] =>
  ['-ss', String(seconds), '-i', inputPath(video), '-map', '0:v:0', '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'ppm', '-']

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** Saves the PNG under the first free name cutout.png, cutout-2.png, ... (claimed with 'wx', so never over another file or through a link) and reads its size. */
function save(png: Buffer, work: WorkFolder): CutoutFile {
  if (png.length < 24 || !png.subarray(0, 8).equals(PNG_SIGNATURE)) throw new UserError('The cutout helper gave an answer that could not be read.', 2, png.subarray(0, 400).toString())
  for (let n = 1; ; n++) {
    const path = work.path(n === 1 ? 'cutout.png' : `cutout-${n}.png`)
    try {
      writeFileSync(path, png, { flag: 'wx' })
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'EEXIST') continue
      throw error
    }
    return { path, href: `data:image/png;base64,${png.toString('base64')}`, width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
  }
}
