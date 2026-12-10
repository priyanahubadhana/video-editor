import { runCut } from './steps/cut/cut-command.ts'
import { explainFailure } from './domain/user-error.ts'
import { formatCutSummary } from './steps/cut/cut-summary.ts'
import { realFfmpeg } from './adapters/ffmpeg.ts'
import { realOutputFolder } from './adapters/output-folder.ts'
import { parseArgs } from './parse-args.ts'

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
  const invocation = parseArgs(process.argv.slice(2))
  outDir = invocation.outDir
  console.log(formatCutSummary(await runCut({
    clip: invocation.clip, output: realOutputFolder(outDir), ffmpeg: realFfmpeg, settings: invocation.settings,
    signal: stop.signal, onProgress: reportProgress,
  })))
} catch (error) {
  if (stoppedBy !== undefined) {
    console.error(`Stopped by ${stoppedBy}. Nothing was left half-made in ${outDir}.`)
    process.exit(stoppedBy === 'SIGINT' ? 130 : 143)
  }
  const failure = explainFailure(error)
  console.error(failure.message)
  process.exit(failure.exitCode)
}
