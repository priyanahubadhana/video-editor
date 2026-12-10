import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'

/** Finds the real ffmpeg by searching PATH (with PATHEXT on Windows); throws when there is none. */
function findRealFfmpeg(): string {
  const extensions = process.platform === 'win32' ? (process.env.PATHEXT ?? '.EXE').split(';') : ['']
  for (const folder of (process.env.PATH ?? '').split(delimiter)) {
    for (const extension of extensions) {
      const candidate = join(folder, `ffmpeg${extension}`)
      if (folder !== '' && existsSync(candidate)) return candidate
    }
  }
  throw new Error('ffmpeg is not on PATH; the e2e tests need it')
}

/**
 * Makes a folder holding an `ffmpeg` that behaves like the real one except when it renders
 * (the first call that encodes video, with `libx264`): it writes half an output file, prints an error and exits 1.
 * The fake is a node script (plus an `ffmpeg.cmd` shim for Windows), so it needs no shell.
 * Put the returned folder first on PATH (joined with `path.delimiter`). Probing and silence detection still use the real tools.
 */
export function makeRenderFailingBin(dir: string): string {
  const bin = join(dir, 'fake-bin')
  mkdirSync(bin)
  const script = join(bin, 'ffmpeg')
  writeFileSync(script, `#!${process.execPath}
const { spawnSync } = require('node:child_process')
const { writeFileSync } = require('node:fs')
const args = process.argv.slice(2)
if (args.includes('libx264')) {
  writeFileSync(args[args.length - 1], 'half a file')
  console.error('fake render failed: disk went away')
  process.exit(1)
}
const result = spawnSync(${JSON.stringify(findRealFfmpeg())}, args, { stdio: 'inherit' })
process.exit(result.status ?? 1)
`)
  chmodSync(script, 0o755)
  writeFileSync(join(bin, 'ffmpeg.cmd'), `@"${process.execPath}" "%~dp0ffmpeg" %*\r\n`)
  return bin
}
