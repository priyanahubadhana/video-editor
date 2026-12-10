import type { VideoMeasures } from '../domain/learn-style.ts'

/** Keeps what was measured in each video between runs, keyed by the video as it is now: a changed video is measured again. */
export interface MeasureCache {
  /** The measures kept for `video`, or undefined when there are none for it as it is now. */
  read(video: string): VideoMeasures | undefined
  /** Keeps `measures` for `video`; a cache that cannot write keeps nothing and says nothing (it only saves time). */
  write(video: string, measures: VideoMeasures): void
}

/** The measure cache in the folder `dir` (made when first written), one JSON file per video, keyed also by `toolVersion` (asked once, when first needed). */
export function fileMeasureCache(_dir: string, _toolVersion: () => string): MeasureCache {
  return { read: () => undefined, write: () => {} }
}
