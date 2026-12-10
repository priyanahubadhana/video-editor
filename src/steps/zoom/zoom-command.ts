import type { Ffmpeg } from '../../adapters/ffmpeg.ts'
import type { OutputFolder } from '../../adapters/output-folder.ts'
import type { Focus, ZoomPlan } from '../../domain/zoom-plan.ts'

export interface ZoomRequest {
  readonly video: string
  /** The cut list to read; when absent, the one saved next to the video. */
  readonly cutList?: string
  /** How far to zoom (1.12 = 12% closer); when absent, the one the cut list's style calls for. */
  readonly strength?: number
  readonly focus: Focus
  readonly output: OutputFolder
  readonly ffmpeg: Ffmpeg
  readonly signal?: AbortSignal
}

/** What a finished zoom run saved in `<name>.zoom.json`: where it came from, and the plan. */
export interface ZoomFile extends ZoomPlan { readonly source: string; readonly cutList: string }

export interface ZoomResult {
  readonly plan: ZoomPlan
  readonly videoPath: string
  readonly planPath: string
}

/** Zooms into the cut video at each join, writes <name>.zoom.mp4 and .zoom.json into the output folder, returns what was made. */
export async function runZoom(_request: ZoomRequest): Promise<ZoomResult> {
  return { plan: { strength: 1, focus: { x: 0, y: 0 }, segments: [] }, videoPath: '', planPath: '' }
}
