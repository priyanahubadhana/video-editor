import { chmodSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Word } from '../domain/words.ts'

/**
 * Writes a stand-in for the Python interpreter: an executable that ignores its arguments, notes them in `<dir>/fake-python.args` and what was written to its standard input in `<dir>/fake-python.stdin`
 * and prints `output` on stdout (and exits with `exitCode`, with `stderr` on stderr). Returns its path, to use as VE_PYTHON.
 * With `readsStdin: false` it reads nothing from its standard input (like a Python that fails on import) and notes nothing in `.stdin`.
 * With `outputBytes` it prints those bytes after `output` (a picture, for a helper that answers in PNG).
 */
export function writeFakePython(dir: string, options: { readonly output: string; readonly outputBytes?: Buffer; readonly exitCode?: number; readonly stderr?: string; readonly readsStdin?: boolean }): string {
  const script = join(dir, 'fake-python')
  writeFileSync(script, `#!${process.execPath}
require('node:fs').writeFileSync(__dirname + '/fake-python.args', JSON.stringify(process.argv.slice(2)))
${options.readsStdin === false ? '' : "require('node:fs').writeFileSync(__dirname + '/fake-python.stdin', require('node:fs').readFileSync(0))"}
process.stderr.write(${JSON.stringify(options.stderr ?? '')})
process.stdout.write(${JSON.stringify(options.output)})
process.stdout.write(Buffer.from(${JSON.stringify((options.outputBytes ?? Buffer.alloc(0)).toString('base64'))}, 'base64'))
process.exit(${options.exitCode ?? 0})
`)
  chmodSync(script, 0o755)
  return script
}

/** A fake interpreter that "hears" these words. */
export function writeFakeTranscriber(dir: string, words: readonly Word[]): string {
  return writeFakePython(dir, { output: JSON.stringify(words) })
}

/** A file standing in for the Whisper model (the fake interpreter never reads it). */
export function writeFakeModel(dir: string): string {
  const model = join(dir, 'fake-model.bin')
  writeFileSync(model, 'not a model')
  return model
}

/**
 * A fake interpreter that hangs until it is killed, like a long transcription: it notes its pid in `<dir>/hanging.pid` (written whole, then renamed into place,
 * so a watcher never sees half a pid) and does nothing else. Returns its path, to use as VE_PYTHON.
 */
export function writeHangingPython(dir: string): string {
  const script = join(dir, 'hanging-python')
  writeFileSync(script, `#!${process.execPath}
const { writeFileSync, renameSync } = require('node:fs')
writeFileSync(__dirname + '/hanging.pid.tmp', String(process.pid))
renameSync(__dirname + '/hanging.pid.tmp', __dirname + '/hanging.pid')
require('node:net').createServer().listen(0) // an open listener keeps it alive until it is killed; no timer
`)
  chmodSync(script, 0o755)
  return script
}

/**
 * A fake interpreter for the thumbnail helpers: as find-faces.py it reads the frames and answers 4 frames (320x180) each with one clear face;
 * as cut-out.py it notes its pid in `<dir>/hanging.pid` (like writeHangingPython) and hangs until it is killed. Returns its path, to use as VE_PYTHON.
 */
export function writeHangingCutoutPython(dir: string): string {
  const script = join(dir, 'hanging-cutout-python')
  const frame = { width: 320, height: 180, faces: [{ box: { x: 120, y: 40, width: 80, height: 80 }, leftEye: { x: 145, y: 70 }, rightEye: { x: 175, y: 70 }, sharpness: 10 }] }
  writeFileSync(script, `#!${process.execPath}
const { readFileSync, writeFileSync, renameSync } = require('node:fs')
if (process.argv[2].endsWith('find-faces.py')) {
  readFileSync(0)
  process.stdout.write(${JSON.stringify(JSON.stringify([frame, frame, frame, frame]))})
} else {
  writeFileSync(__dirname + '/hanging.pid.tmp', String(process.pid))
  renameSync(__dirname + '/hanging.pid.tmp', __dirname + '/hanging.pid')
  require('node:net').createServer().listen(0) // an open listener keeps it alive until it is killed; no timer
}
`)
  chmodSync(script, 0o755)
  return script
}
