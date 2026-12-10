import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import type { Ffmpeg } from './ffmpeg.ts'
import { planCuts } from './planner/plan-cuts.ts'
import { snapToFrames } from './planner/snap-to-frames.ts'
import { parseSilences } from './silence/parse-silences.ts'
import type { CutSettings, CutStyleName } from './settings.ts'

export interface CutList {
  readonly source: string
  readonly style: CutStyleName
  readonly noiseDb: number
  readonly sourceSeconds: number
  readonly outputSeconds: number
  readonly parts: readonly { readonly start: number; readonly end: number }[]
}

/** Cuts the silences out of `clip`, writes out/<name>.cut.mp4 and .cut.json under `outDir`, returns the summary line. */
export function runCut(clip: string, outDir: string, ffmpeg: Ffmpeg, settings: CutSettings): string {
  const info = ffmpeg.probe(clip)
  const silences = parseSilences(ffmpeg.detectSilence(clip, settings), info.seconds)
  const parts = snapToFrames(planCuts(info.seconds, silences, settings), info.fps, info.seconds)
  const outputSeconds = parts.reduce((sum, part) => sum + part.end - part.start, 0)

  mkdirSync(outDir, { recursive: true })
  const name = basename(clip, extname(clip))
  ffmpeg.render(clip, parts, join(outDir, `${name}.cut.mp4`))
  const list: CutList = {
    source: clip, style: settings.style, noiseDb: settings.noiseDb,
    sourceSeconds: info.seconds, outputSeconds, parts,
  }
  writeFileSync(join(outDir, `${name}.cut.json`), JSON.stringify(list, null, 2))

  const removed = ((info.seconds - outputSeconds) / info.seconds) * 100
  return `${info.seconds.toFixed(2)} s -> ${outputSeconds.toFixed(2)} s (${removed.toFixed(0)}% removed), style ${settings.style}, noise floor ${settings.noiseDb} dB`
}
