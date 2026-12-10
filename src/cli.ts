import { CutError, runCut } from './cut-command.ts'
import { realFfmpeg } from './ffmpeg.ts'
import { CUT_STYLES, isCutStyleName } from './settings.ts'

const [command, clip, ...options] = process.argv.slice(2)
if (command !== 'cut' || clip === undefined) {
  console.error('Usage: node src/cli.ts cut <clip> [--style calm|normal|punchy] [--noise <dB>] [--out <folder>]')
  process.exit(1)
}
const NEEDS = {
  '--style': `--style needs a style name: ${Object.keys(CUT_STYLES).join(', ')}`,
  '--noise': '--noise needs a number in dB, for example --noise -30',
  '--out': '--out needs a folder, for example --out edits',
} as const
for (let i = 0; i < options.length; i += 2) {
  const option = options[i] ?? ''
  if (!(option in NEEDS)) {
    console.error(`Unknown option "${option}". Valid flags: ${Object.keys(NEEDS).join(', ')}`)
    process.exit(1)
  }
  const value = options[i + 1]
  if (value === undefined || value.startsWith('--')) {
    console.error(NEEDS[option as keyof typeof NEEDS])
    process.exit(1)
  }
}
const styleFlag = options.indexOf('--style')
const style = styleFlag >= 0 ? options[styleFlag + 1] ?? '' : 'normal'
if (!isCutStyleName(style)) {
  console.error(`Unknown style "${style}". Styles: ${Object.keys(CUT_STYLES).join(', ')}`)
  process.exit(1)
}
const noiseFlag = options.indexOf('--noise')
const noiseText = noiseFlag >= 0 ? options[noiseFlag + 1] ?? '' : undefined
const noiseDb = noiseText === undefined ? CUT_STYLES[style].noiseDb : Number(noiseText)
if (noiseText?.trim() === '' || !Number.isFinite(noiseDb)) {
  console.error("--noise needs a number in dB, for example --noise -30")
  process.exit(1)
}
const outFlag = options.indexOf('--out')
const outDir = outFlag >= 0 ? options[outFlag + 1] ?? '' : 'out'
if (outDir === '') {
  console.error('--out needs a folder, for example --out edits')
  process.exit(1)
}
try {
  console.log(runCut({ clip, outDir, ffmpeg: realFfmpeg, settings: { ...CUT_STYLES[style], noiseDb } }))
} catch (error) {
  if (!(error instanceof CutError)) throw error
  console.error(error.message)
  process.exit(error.exitCode)
}
