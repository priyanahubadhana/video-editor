// Cuts the person out of a picked frame for the thumbnail (src/domain/thumb-layout.ts places it): MediaPipe's selfie segmenter through scripts/cut-out.py.
import { writeFileSync } from 'node:fs'
import type { Box } from '../domain/frame-picker.ts'
import type { Cutout } from '../domain/thumb-layout.ts'
import { UserError } from '../domain/user-error.ts'
import { framedPhoto } from '../domain/framed-photo.ts'
import { createMediaPipeHelper, inputPath, runPiped } from './mediapipe-helper.ts'
import { rasterise } from './rasterise.ts'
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
  /** The person in `frame` as a tight-cropped RGBA PNG, saved in `work` (never over another file); the framed photo when there is no face or no person. Throws a UserError (exit 2) when a tool is missing or fails. */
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
      const stopped = 'Cutting out the person was stopped before it finished.'
      const unreadable = `ffmpeg could not read a frame at ${seconds} s of the video ${video}.`
      const framed = async (): Promise<CutoutFile> => save(rasterise(framedPhoto(asCutout(await runPiped({ ffmpegArgs: centreArgs(video, seconds), signal, stopped, unreadable }))).svg), work)
      if (face === undefined) return framed()
      const png = await helper.run({
        args: [face.x, face.y, face.width, face.height].map(String),
        ffmpegArgs: frameArgs(video, seconds),
        signal,
        stopped,
        unreadable,
      })
      // the helper prints nothing when the segmenter sees no person: the framed photo stands in, as with no face
      return png.length === 0 ? framed() : save(png, work)
    },
    check: (signal) => helper.check(signal),
  }
}

/** ffmpeg's arguments for the one full-size frame at `seconds`, as a binary PPM on stdout. */
const frameArgs = (video: string, seconds: number): string[] =>
  ['-ss', String(seconds), '-i', inputPath(video), '-map', '0:v:0', '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'ppm', '-']

/** The share of the frame's height the no-face crop is wide (a 4:5 portrait, like the space a cutout stands in). */
const CENTRE_ASPECT = 0.8

/** ffmpeg's arguments for the frame at `seconds` cropped to the largest 4:5 portrait around its centre, as a PNG on stdout. */
const centreArgs = (video: string, seconds: number): string[] =>
  ['-ss', String(seconds), '-i', inputPath(video), '-map', '0:v:0', '-frames:v', '1', '-vf', `crop='min(iw,ih*${CENTRE_ASPECT})':'min(ih,iw/${CENTRE_ASPECT})'`, '-f', 'image2pipe', '-c:v', 'png', '-']

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** The PNG as an image the SVG can load, with its size; a UserError when it is not a PNG. */
function asCutout(png: Buffer): Cutout {
  if (png.length < 24 || !png.subarray(0, 8).equals(PNG_SIGNATURE)) throw new UserError('The cutout helper gave an answer that could not be read.', 2, png.subarray(0, 400).toString())
  return { href: `data:image/png;base64,${png.toString('base64')}`, width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
}

/** Saves the PNG under the first free name cutout.png, cutout-2.png, ... (claimed with 'wx', so never over another file or through a link) and reads its size. */
function save(png: Buffer, work: WorkFolder): CutoutFile {
  const cutout = asCutout(png)
  for (let n = 1; ; n++) {
    const path = work.path(n === 1 ? 'cutout.png' : `cutout-${n}.png`)
    try {
      writeFileSync(path, png, { flag: 'wx' })
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'EEXIST') continue
      throw error
    }
    return { path, ...cutout }
  }
}
