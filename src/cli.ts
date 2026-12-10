import { runCut } from './cut-command.ts'
import { realFfmpeg } from './ffmpeg.ts'
import { CUT_STYLES, isCutStyleName } from './settings.ts'

const [command, clip, ...options] = process.argv.slice(2)
if (command !== 'cut' || clip === undefined) {
  console.error('Usage: node src/cli.ts cut <clip> [--style calm|normal|punchy] [--noise <dB>]')
  process.exit(1)
}
const styleFlag = options.indexOf('--style')
const style = styleFlag >= 0 ? options[styleFlag + 1] ?? '' : 'normal'
if (!isCutStyleName(style)) {
  console.error(`Unknown style "${style}". Styles: ${Object.keys(CUT_STYLES).join(', ')}`)
  process.exit(1)
}
const noiseFlag = options.indexOf('--noise')
const noiseDb = noiseFlag >= 0 ? Number(options[noiseFlag + 1]) : CUT_STYLES[style].noiseDb
if (!Number.isFinite(noiseDb)) {
  console.error("--noise needs a number in dB, for example --noise -30")
  process.exit(1)
}
console.log(runCut(clip, 'out', realFfmpeg, { ...CUT_STYLES[style], noiseDb }))
