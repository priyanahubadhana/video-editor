import { runCut } from './cut-command.ts'
import { formatCutSummary } from './cut-summary.ts'
import { explainFailure } from './cut-error.ts'
import { realFfmpeg } from './ffmpeg.ts'
import { realOutputFolder } from './output-folder.ts'
import { CUT_STYLES, isCutStyleName } from './settings.ts'

/** Every flag the cut command accepts, with what to say when its value is missing or bad. */
const FLAGS = {
  '--style': `--style needs a style name: ${Object.keys(CUT_STYLES).join(', ')}`,
  '--noise': '--noise needs a number in dB, for example --noise -30',
  '--out': '--out needs a folder, for example --out edits',
} as const
type Flag = keyof typeof FLAGS

const isFlag = (option: string): option is Flag => Object.hasOwn(FLAGS, option)

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

/** Reads `--flag value` pairs into a map; stops with exit 1 on an unknown flag or a missing value. */
function parseFlags(options: readonly string[]): Map<Flag, string> {
  const values = new Map<Flag, string>()
  for (let i = 0; i < options.length; i += 2) {
    const option = options[i] ?? ''
    if (!isFlag(option)) return fail(`Unknown option "${option}". Valid flags: ${Object.keys(FLAGS).join(', ')}`)
    const value = options[i + 1]
    if (value === undefined || value.startsWith('--')) return fail(FLAGS[option])
    if (values.has(option)) return fail(`${option} given twice`)
    values.set(option, value)
  }
  return values
}

const [command, clip, ...rest] = process.argv.slice(2)
if (command !== 'cut' || clip === undefined) {
  fail('Usage: node src/cli.ts cut <clip> [--style calm|normal|punchy] [--noise <dB>] [--out <folder>]')
}
const flags = parseFlags(rest)

const style = flags.get('--style') ?? 'normal'
if (!isCutStyleName(style)) fail(`Unknown style "${style}". Styles: ${Object.keys(CUT_STYLES).join(', ')}`)

const noiseText = flags.get('--noise')
const noiseDb = noiseText === undefined ? CUT_STYLES[style].noiseDb : Number(noiseText)
if (noiseText?.trim() === '' || !Number.isFinite(noiseDb)) fail(FLAGS['--noise'])

const outDir = flags.get('--out') ?? 'out'
if (outDir === '') fail(FLAGS['--out'])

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

try {
  console.log(formatCutSummary(await runCut({
    clip, output: realOutputFolder(outDir), ffmpeg: realFfmpeg, settings: { ...CUT_STYLES[style], noiseDb },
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
