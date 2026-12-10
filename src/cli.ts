import { CutError, runCut } from './cut-command.ts'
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

try {
  console.log(runCut({ clip, output: realOutputFolder(outDir), ffmpeg: realFfmpeg, settings: { ...CUT_STYLES[style], noiseDb } }))
} catch (error) {
  if (!(error instanceof CutError)) throw error
  console.error(error.message)
  process.exit(error.exitCode)
}
