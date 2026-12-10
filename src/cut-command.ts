import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { basename, extname, join, resolve, sep } from 'node:path'
import type { Ffmpeg } from './ffmpeg.ts'
import { planCuts } from './planner/plan-cuts.ts'
import { snapToFrames } from './planner/snap-to-frames.ts'
import { parseSilences } from './silence/parse-silences.ts'
import type { CutSettings, CutStyleName } from './settings.ts'

/** A failure the owner should read about: 1 = bad input, 2 = ffmpeg failed. */
export class CutError extends Error {
  readonly exitCode: 1 | 2
  constructor(message: string, exitCode: 1 | 2) { super(message); this.exitCode = exitCode }
}

export interface CutList {
  readonly source: string
  readonly style: CutStyleName
  readonly noiseDb: number
  readonly sourceSeconds: number
  readonly outputSeconds: number
  readonly parts: readonly { readonly start: number; readonly end: number }[]
}

/** `<base>.cut`, or `<base>.cut-2`, `-3`, ... when either output file already exists. Never overwrites. */
function freeName(outDir: string, base: string): string {
  for (let n = 1; ; n++) {
    const name = n === 1 ? `${base}.cut` : `${base}.cut-${n}`
    if (!existsSync(join(outDir, `${name}.mp4`)) && !existsSync(join(outDir, `${name}.json`))) return name
  }
}

/** Cuts the silences out of `clip`, writes out/<name>.cut.mp4 and .cut.json under `outDir`, returns the summary line. */
export function runCut(clip: string, outDir: string, ffmpeg: Ffmpeg, settings: CutSettings): string {
  if (resolve(outDir).split(sep).includes('inbox')) {
    throw new CutError(`Refusing to write into inbox/ (${resolve(outDir)}): raw footage there is read-only. Use another --out folder.`, 1)
  }
  if (!existsSync(clip)) throw new CutError(`File not found: ${clip}`, 1)
  const info = ffmpeg.probe(clip)
  if (!ffmpeg.hasAudio(clip)) throw new CutError(`${clip} has no audio track, so there are no pauses to cut.`, 1)
  const silences = parseSilences(ffmpeg.detectSilence(clip, settings), info.seconds)
  const parts = snapToFrames(planCuts(info.seconds, silences, settings), info.fps, info.seconds)
  if (parts.length === 0) throw new CutError(`${clip} has only silence, so there is nothing to keep.`, 1)
  const outputSeconds = parts.reduce((sum, part) => sum + part.end - part.start, 0)

  mkdirSync(outDir, { recursive: true })
  const name = freeName(outDir, basename(clip, extname(clip)))
  ffmpeg.render(clip, parts, join(outDir, `${name}.mp4`))
  const list: CutList = {
    source: clip, style: settings.style, noiseDb: settings.noiseDb,
    sourceSeconds: info.seconds, outputSeconds, parts,
  }
  writeFileSync(join(outDir, `${name}.json`), JSON.stringify(list, null, 2))

  const removed = ((info.seconds - outputSeconds) / info.seconds) * 100
  const nothingToCut = info.seconds - outputSeconds < 1 / info.fps ? ' - nothing to cut, re-encoded copy written' : ''
  return `${info.seconds.toFixed(2)} s -> ${outputSeconds.toFixed(2)} s (${removed.toFixed(0)}% removed), style ${settings.style}, noise floor ${settings.noiseDb} dB${nothingToCut}`
}
