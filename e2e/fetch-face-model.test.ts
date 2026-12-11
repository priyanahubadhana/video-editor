import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { useTempDirs } from '../src/testing/run-cli.ts'

const SCRIPT = resolve(import.meta.dirname, '../scripts/fetch-face-model.mjs')
const MODEL_BYTES = Buffer.from('a stand-in for the face model')
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex')

interface Run { readonly code: number; readonly stdout: string; readonly stderr: string }

/** Runs the fetch script without blocking this process (the test's own server must answer it). */
async function fetchModel(...args: string[]): Promise<Run> {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [SCRIPT, ...args])
    return { code: 0, stdout, stderr }
  } catch (error: unknown) {
    const failed = error as { code?: number; stdout?: string; stderr?: string }
    return { code: failed.code ?? -1, stdout: failed.stdout ?? '', stderr: failed.stderr ?? '' }
  }
}

describe('scripts/fetch-face-model.mjs', () => {
  const tempDir = useTempDirs('fetch-face-model-')
  let server: Server | undefined
  afterEach(async () => {
    await new Promise((closed) => { if (server === undefined) closed(undefined); else { server.closeAllConnections(); server.close(closed) } })
    server = undefined
  })
  /** Serves `bytes` at every path on a local port; returns the URL of the model. */
  const serve = async (bytes: Buffer): Promise<string> => {
    server = createServer((_request, response) => { response.end(bytes) })
    await new Promise<void>((listening) => server?.listen(0, '127.0.0.1', listening))
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/blaze_face_short_range.tflite`
  }

  it('downloads the model into the folder, checks its sha256 and says where it put it', async () => {
    const dir = tempDir()
    const url = await serve(MODEL_BYTES)

    const run = await fetchModel('--url', url, '--sha256', sha256(MODEL_BYTES), '--to', dir)

    const model = join(dir, 'blaze_face_short_range.tflite')
    expect(run.code).toBe(0)
    expect(existsSync(model) && readFileSync(model)).toEqual(MODEL_BYTES)
    expect(run.stdout).toBe(`Saved the face model to ${model}\n`)
  })

  it('saves nothing and says so when the download is not the expected file', async () => {
    const dir = tempDir()
    const url = await serve(Buffer.from('something else'))

    const run = await fetchModel('--url', url, '--sha256', sha256(MODEL_BYTES), '--to', dir)

    expect(run.code).toBe(1)
    expect(run.stderr).toBe(`The downloaded file is not the expected face model (sha256 ${sha256(Buffer.from('something else'))}, expected ${sha256(MODEL_BYTES)}). Nothing was saved.\n`)
    expect(readdirSync(dir)).toEqual([])
  })

  it('never overwrites a file already under the model name: the right model is kept as it is, anything else is refused', async () => {
    const dir = tempDir()
    const url = await serve(MODEL_BYTES)
    const model = join(dir, 'blaze_face_short_range.tflite')
    writeFileSync(model, 'my own file')

    const refused = await fetchModel('--url', url, '--sha256', sha256(MODEL_BYTES), '--to', dir)
    expect(refused.code).toBe(1)
    expect(refused.stderr).toBe(`A file is already at ${model} but it is not the expected face model. Move it somewhere else and run this again.\n`)
    expect(readFileSync(model, 'utf8')).toBe('my own file')

    writeFileSync(model, MODEL_BYTES)
    const kept = await fetchModel('--url', url, '--sha256', sha256(MODEL_BYTES), '--to', dir)
    expect(kept.code).toBe(0)
    expect(kept.stdout).toBe(`The face model is already there: ${model}\n`)
    expect(readdirSync(dir)).toEqual(['blaze_face_short_range.tflite'])
  })

  it('never writes through a link planted under the model name, even one pointing at a file that does not exist yet', async () => {
    const dir = tempDir()
    const url = await serve(MODEL_BYTES)
    const models = join(dir, 'models')
    const protectedFile = join(dir, 'protected', 'owner.tflite')
    mkdirSync(models)
    mkdirSync(join(dir, 'protected'))
    const model = join(models, 'blaze_face_short_range.tflite')
    symlinkSync(protectedFile, model)

    const run = await fetchModel('--url', url, '--sha256', sha256(MODEL_BYTES), '--to', models)

    expect(run.code).toBe(1)
    expect(run.stderr).toBe(`Something is already at ${model} (a link to a file that is not there). Move it somewhere else and run this again.\n`)
    expect(existsSync(protectedFile)).toBe(false)
    expect(readdirSync(models)).toEqual(['blaze_face_short_range.tflite'])
  })

  it('two runs at once both end with the one model in place and leave no part files', async () => {
    const dir = tempDir()
    const url = await serve(MODEL_BYTES)
    const args = ['--url', url, '--sha256', sha256(MODEL_BYTES), '--to', dir]

    const runs = await Promise.all([fetchModel(...args), fetchModel(...args)])

    expect(runs.map((run) => run.code)).toEqual([0, 0])
    expect(readdirSync(dir)).toEqual(['blaze_face_short_range.tflite'])
    expect(readFileSync(join(dir, 'blaze_face_short_range.tflite'))).toEqual(MODEL_BYTES)
  })

  it('fetches the cutout model (selfie_segmenter.tflite) the same way, named by the file in the URL', async () => {
    const dir = tempDir()
    const url = (await serve(MODEL_BYTES)).replace('blaze_face_short_range.tflite', 'selfie_segmenter.tflite')

    const run = await fetchModel('--url', url, '--sha256', sha256(MODEL_BYTES), '--to', dir)

    const model = join(dir, 'selfie_segmenter.tflite')
    expect(run.stdout).toBe(`Saved the cutout model to ${model}\n`)
    expect(run.code).toBe(0)
    expect(readdirSync(dir)).toEqual(['selfie_segmenter.tflite'])
    expect(readFileSync(model)).toEqual(MODEL_BYTES)
  })

  it('gives up on a server that never finishes the download, saving nothing', async () => {
    const dir = tempDir()
    // the server sends the start of the file, then nothing more
    server = createServer((_request, response) => { response.writeHead(200, { 'content-length': '1000' }); response.write('half') })
    await new Promise<void>((listening) => server?.listen(0, '127.0.0.1', listening))
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/blaze_face_short_range.tflite`

    const run = await fetchModel('--url', url, '--sha256', sha256(MODEL_BYTES), '--to', dir, '--timeout', '1')

    expect(run.code).toBe(1)
    expect(run.stderr).toBe(`The face model could not be downloaded from ${url}: it took longer than 1 s. Check the internet connection and run this again.\n`)
    expect(readdirSync(dir)).toEqual([])
  })

  it('refuses a download bigger than any model could be (10 MB), saving nothing', async () => {
    const dir = tempDir()
    const url = await serve(Buffer.alloc(10 * 1024 * 1024 + 1))

    const run = await fetchModel('--url', url, '--sha256', sha256(MODEL_BYTES), '--to', dir)

    expect(run.code).toBe(1)
    expect(run.stderr).toBe(`The file at ${url} is bigger than 10 MB, far bigger than the face model. Nothing was saved.\n`)
    expect(readdirSync(dir)).toEqual([])
  })
})
