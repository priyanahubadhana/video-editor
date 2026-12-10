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
 * Writes `<dir>/fake-bin/ffmpeg` (a node script, plus an `ffmpeg.cmd` shim for Windows, so no shell is needed).
 * It is the real ffmpeg, except that `trigger` (a JS condition over `args`) swaps in `body` (JS) for that call.
 * Put the returned folder first on PATH (joined with `path.delimiter`). Probing and silence detection still use the real tools.
 */
function writeFakeBin(dir: string, trigger: string, body: string): string {
  const bin = join(dir, 'fake-bin')
  mkdirSync(bin)
  const script = join(bin, 'ffmpeg')
  writeFileSync(script, `#!${process.execPath}
const { spawnSync } = require('node:child_process')
const { writeFileSync } = require('node:fs')
const args = process.argv.slice(2)
if (${trigger}) {
${body}
}
const result = spawnSync(${JSON.stringify(findRealFfmpeg())}, args, { stdio: 'inherit' })
process.exit(result.status ?? 1)
`)
  chmodSync(script, 0o755)
  writeFileSync(join(bin, 'ffmpeg.cmd'), `@"${process.execPath}" "%~dp0ffmpeg" %*\r\n`)
  return bin
}

/** A bin whose first video-encoding call (`libx264`) writes half a file, prints an error and exits 1. */
export function makeRenderFailingBin(dir: string): string {
  return writeFakeBin(dir, "args.includes('libx264')", `
  writeFileSync(args[args.length - 1], 'half a file')
  console.error('fake render failed: disk went away')
  process.exit(1)`)
}

/**
 * A bin whose call matching `trigger` (a JS condition over `args`) writes half a file to its output, notes its pid in `<dir>/fake-bin/hanging.pid`,
 * and then hangs for 20 s (and writes `ran-to-the-end` next to the pid file if nothing stopped it first), like a long render (with `secondsToStop`, it takes that long to exit after SIGTERM).
 * With `quietOnInterrupt`, Ctrl+C (SIGINT) makes it exit 255 saying nothing, as the real ffmpeg does with `-loglevel error`.
 * Returns the bin folder; watch for the pid file to appear to see that the render has started.
 */
export function makeHangingBin(dir: string, trigger: string, options: { readonly secondsToStop?: number; readonly quietOnInterrupt?: boolean } = {}): string {
  // a slow stopper: SIGTERM is heard, but the process needs a while to let go of its file, as ffmpeg does when it finishes the write
  const slowStop = options.secondsToStop === undefined ? '' : `
  process.on('SIGTERM', () => setTimeout(() => process.exit(255), ${options.secondsToStop * 1000}))`
  const interrupt = options.quietOnInterrupt === true ? `
  process.on('SIGINT', () => process.exit(255))` : ''
  return writeFakeBin(dir, trigger, `
  writeFileSync(args[args.length - 1], 'half a file')
  // written whole, then renamed into place, so a watcher never sees a half-written pid
  writeFileSync(__dirname + '/hanging.pid.tmp', String(process.pid))
  require('node:fs').renameSync(__dirname + '/hanging.pid.tmp', __dirname + '/hanging.pid')${slowStop}${interrupt}
  // reaching the end of the hang means nobody stopped it: say so
  setTimeout(() => { writeFileSync(__dirname + '/ran-to-the-end', ''); process.exit(1) }, 20000)
  return`)
}

/** The hanging bin for the cut's final join (the `concat` call). */
export const makeHangingJoinBin = (dir: string, options: { readonly secondsToStop?: number } = {}): string =>
  makeHangingBin(dir, "args.includes('concat')", options)

/** The hanging bin for the zoom's single render pass (its perspective filter on the command line, or a filter script for a long one). */
export const makeHangingZoomBin = (dir: string, options: { readonly secondsToStop?: number } = {}): string =>
  makeHangingBin(dir, "args.includes('-filter_script:v') || args.some((arg) => arg.includes('perspective='))", options)

/** A bin whose first video-encoding call (`libx264`) is killed by SIGKILL, as the out-of-memory killer would. */
export function makeKilledRenderBin(dir: string): string {
  return writeFakeBin(dir, "args.includes('libx264')", "  process.kill(process.pid, 'SIGKILL')")
}
