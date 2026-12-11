import type { Stage, StepEnv } from '../step.ts'

/** What to call the thumbnails, where to put them, and the title words (the transcript's main words when absent). */
export interface ThumbOptions {
  readonly outDir: string
  readonly title?: string
}

export interface ThumbResult {
  readonly videoPath: string
  readonly thumbnails: readonly string[]
  readonly checkPath: string
  readonly title: string
}

export async function runThumb(video: string, _options: ThumbOptions, _env: StepEnv): Promise<ThumbResult> {
  return { videoPath: video, thumbnails: [], checkPath: '', title: '' }
}

export const formatThumb = ({ thumbnails }: ThumbResult): string => thumbnails.join(', ')

export const thumbStage: Stage<ThumbOptions, ThumbResult> = { name: 'thumbnails', run: runThumb, format: formatThumb, report: formatThumb }
