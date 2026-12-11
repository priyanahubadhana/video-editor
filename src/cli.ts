import { tmpdir } from 'node:os'
import { explainFailure } from './explain-failure.ts'
import { createCutoutMaker } from './adapters/cutout.ts'
import { createFaceFinder } from './adapters/face-finder.ts'
import { ffmpegVersion, realFfmpeg } from './adapters/ffmpeg.ts'
import { fileMeasureCache, measureCacheFolder } from './adapters/measure-cache.ts'
import { realOutputFolder } from './adapters/output-folder.ts'
import { removeStaleTemp } from './adapters/stale-temp.ts'
import { createTranscriber } from './adapters/whisper.ts'
import { parseArgs } from './parse-args.ts'
import { STEPS } from './steps/index.ts'

const stop = new AbortController()
let stoppedBy: 'SIGINT' | 'SIGTERM' | undefined
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { stoppedBy = signal; stop.abort() })

/** Tells the owner which part is being rendered: the first, the last, and at most one line a second in between. */
let lastProgress = 0
function reportProgress(part: number, parts: number): void {
  const now = Date.now()
  if (part !== 1 && part !== parts && now - lastProgress < 1000) return
  lastProgress = now
  console.error(`rendering part ${part} of ${parts}`)
}

let outDir = 'out'
try {
  // a run killed hard leaves its work folders behind; clear the old ones before starting a new job
  try { removeStaleTemp(tmpdir(), Date.now() / 1000) } catch { /* an unreadable temp folder must not stop the job */ }
  const prepared = parseArgs(STEPS, process.argv.slice(2))
  outDir = prepared.outDir
  console.log(await prepared.run({ ffmpeg: realFfmpeg, outputFolder: realOutputFolder, transcriber: createTranscriber(process.env), faceFinder: createFaceFinder(process.env), cutoutMaker: createCutoutMaker(process.env), measureCache: fileMeasureCache(measureCacheFolder(process.env), ffmpegVersion), signal: stop.signal, log: (line) => console.log(line), onProgress: reportProgress }))
} catch (error) {
  if (stoppedBy !== undefined) {
    console.error(`Stopped by ${stoppedBy}. Nothing was left half-made in ${outDir}.`)
    process.exit(stoppedBy === 'SIGINT' ? 130 : 143)
  }
  const failure = explainFailure(error)
  console.error(failure.message)
  process.exit(failure.exitCode)
}
