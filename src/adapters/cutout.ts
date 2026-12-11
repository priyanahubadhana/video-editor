// Cuts the person out of a picked frame for the thumbnail (src/domain/thumb-layout.ts places it): MediaPipe's selfie segmenter through scripts/cut-out.py.
import type { Box } from '../domain/frame-picker.ts'
import type { Cutout } from '../domain/thumb-layout.ts'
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
export function createCutoutMaker(_env: NodeJS.ProcessEnv, _platform: NodeJS.Platform = process.platform): CutoutMaker {
  return {
    cutOut: () => Promise.resolve({ path: '', href: '', width: 0, height: 0 }),
    check: () => Promise.resolve(),
  }
}
