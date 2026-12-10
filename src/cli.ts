import { runCut } from './cut-command.ts'
import { realFfmpeg } from './ffmpeg.ts'

const [command, clip] = process.argv.slice(2)
if (command !== 'cut' || clip === undefined) {
  console.error('Usage: node src/cli.ts cut <clip>')
  process.exit(1)
}
console.log(runCut(clip, 'out', realFfmpeg))
