import type { SampledFrame } from '../domain/frame-picker.ts'

/** The one place that looks for faces in a video. */
export interface FaceFinder {
  /** The faces in frames sampled every SAMPLE_EVERY_SECONDS. */
  findFaces(video: string, signal?: AbortSignal): Promise<SampledFrame[]>
}

/** How often a frame is looked at, seconds. */
export const SAMPLE_EVERY_SECONDS = 0.5

export function createFaceFinder(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): FaceFinder {
  void env
  void platform
  return { findFaces: () => Promise.resolve([]) }
}
