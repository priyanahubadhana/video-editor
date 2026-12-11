import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Resvg } from '@resvg/resvg-js'
import { describe, expect, it } from 'vitest'
import { writeFakePython, writeHangingPython } from '../testing/fake-transcriber.ts'
import { waitForFile } from '../testing/wait-for-file.ts'
import { makeVideoOnlyClip } from '../testing/make-clip.ts'
import { decodePngRgba } from '../testing/png-pixels.ts'
import { useTempDirs } from '../testing/run-cli.ts'
import { deltaE } from '../domain/colour.ts'
import type { WorkFolder } from './output-folder.ts'
import { SetupError, UserError } from '../domain/user-error.ts'
import { createCutoutMaker } from './cutout.ts'

/** A file standing in for the selfie segmenter model (the fake interpreter never reads it). */
const fakeCutoutModel = (dir: string): string => {
  const model = join(dir, 'selfie.tflite')
  writeFileSync(model, 'not a model')
  return model
}

/** A work folder over `dir`, kept after the test so it can be looked at. */
const workFolderIn = (dir: string): WorkFolder => ({
  path: (name) => join(dir, name),
  writeText(name, text) { writeFileSync(join(dir, name), text, { flag: 'wx' }); return join(dir, name) },
  remove: () => {},
})

/** A small RGBA PNG, as the helper prints one. */
const smallPng = (width: number, height: number): Buffer =>
  new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><circle cx="${width / 2}" cy="${height / 2}" r="${width / 3}" fill="#808080"/></svg>`).render().asPng()

const face = { x: 0.4, y: 0.2, width: 0.2, height: 0.3 }

describe('createCutoutMaker', () => {
  const tempDir = useTempDirs('cutout-')

  it('pipes the full-size frame at the given seconds into scripts/cut-out.py (VE_PYTHON, model in VE_CUTOUT_MODEL, face box) and saves the PNG it prints in the work folder', async () => {
    const dir = tempDir()
    const video = makeVideoOnlyClip(dir, 'clip.mp4', 3)
    const png = smallPng(30, 40)
    const python = writeFakePython(dir, { output: '', outputBytes: png })
    const model = fakeCutoutModel(dir)
    const work = tempDir()

    const cutout = await createCutoutMaker({ VE_PYTHON: python, VE_CUTOUT_MODEL: model }).cutOut({ video, seconds: 1.2, face }, workFolderIn(work))

    expect(cutout).toMatchObject({ width: 30, height: 40, href: `data:image/png;base64,${png.toString('base64')}` })
    expect(JSON.parse(readFileSync(join(dir, 'fake-python.args'), 'utf8'))).toEqual([expect.stringMatching(/scripts[\\/]cut-out\.py$/), model, '0.4', '0.2', '0.2', '0.3'])
    const frame = execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', '1.2', '-i', video, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'ppm', '-'])
    expect(readFileSync(join(dir, 'fake-python.stdin')).equals(frame)).toBe(true)
    expect(cutout.path.startsWith(work)).toBe(true)
    expect(readFileSync(cutout.path).equals(png)).toBe(true)
  })

  it('never writes through a link planted under the cutout name, and two cutouts at once get two files', async () => {
    const dir = tempDir()
    const video = makeVideoOnlyClip(dir, 'clip.mp4', 2)
    const python = writeFakePython(dir, { output: '', outputBytes: smallPng(30, 40) })
    const work = join(dir, 'work')
    mkdirSync(work)
    mkdirSync(join(dir, 'protected'))
    const protectedFile = join(dir, 'protected', 'owner.png')
    symlinkSync(protectedFile, join(work, 'cutout.png'))
    const maker = createCutoutMaker({ VE_PYTHON: python, VE_CUTOUT_MODEL: fakeCutoutModel(dir) })

    const cutouts = await Promise.all([maker.cutOut({ video, seconds: 0.5, face }, workFolderIn(work)), maker.cutOut({ video, seconds: 1, face }, workFolderIn(work))])

    expect(existsSync(protectedFile)).toBe(false)
    expect(cutouts.map((cutout) => cutout.path).sort()).toEqual([join(work, 'cutout-2.png'), join(work, 'cutout-3.png')])
    expect(readdirSync(work).sort()).toEqual(['cutout-2.png', 'cutout-3.png', 'cutout.png'])
  })

  it('says in one plain sentence (exit 2) that the cutout model is missing and how to get it, before running anything', async () => {
    const dir = tempDir()
    const video = makeVideoOnlyClip(dir, 'clip.mp4', 1)
    const python = writeFakePython(dir, { output: '', outputBytes: smallPng(30, 40) })
    const model = join(dir, 'selfie_segmenter.tflite')

    const failure = await createCutoutMaker({ VE_PYTHON: python, VE_CUTOUT_MODEL: model }).cutOut({ video, seconds: 0, face }, workFolderIn(tempDir())).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(SetupError)
    expect((failure as SetupError).exitCode).toBe(2)
    expect((failure as SetupError).message).toBe(`The cutout model file is missing (${model}). Get it with: node scripts/fetch-face-model.mjs (it downloads selfie_segmenter.tflite into the models folder), or set VE_CUTOUT_MODEL to where it is.`)
    expect(existsSync(join(dir, 'fake-python.args'))).toBe(false)
  })

  it('check runs cut-out.py with --check and the model, and turns a Python without MediaPipe into a SetupError with the pip command', async () => {
    const dir = tempDir()
    const python = writeFakePython(dir, { output: '', exitCode: 1, stderr: "ModuleNotFoundError: No module named 'mediapipe'\n" })
    const model = fakeCutoutModel(dir)

    const failure = await createCutoutMaker({ VE_PYTHON: python, VE_CUTOUT_MODEL: model }).check().catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(SetupError)
    expect((failure as SetupError).message).toBe('MediaPipe is not installed. Install it with: pip install mediapipe')
    expect(existsSync(join(dir, 'fake-python.args')) && JSON.parse(readFileSync(join(dir, 'fake-python.args'), 'utf8'))).toEqual([expect.stringMatching(/scripts[\\/]cut-out\.py$/), '--check', model])
  })

  it('stops the helper when the stop signal fires, and says it was stopped', async () => {
    const dir = tempDir()
    const video = makeVideoOnlyClip(dir, 'clip.mp4', 2)
    const python = writeHangingPython(dir)
    const stop = new AbortController()
    const work = tempDir()

    const cutting = createCutoutMaker({ VE_PYTHON: python, VE_CUTOUT_MODEL: fakeCutoutModel(dir) }).cutOut({ video, seconds: 1, face }, workFolderIn(work), stop.signal).catch((error: unknown) => error)
    await waitForFile(join(dir, 'hanging.pid'))
    stop.abort()
    const failure = await cutting

    expect(failure).toBeInstanceOf(UserError)
    expect((failure as UserError).message).toBe('Cutting out the person was stopped before it finished.')
    const pid = Number(readFileSync(join(dir, 'hanging.pid'), 'utf8'))
    expect(() => process.kill(pid, 0)).toThrow()
    expect(readdirSync(work)).toEqual([])
  })

  it('with no face, puts the frame cropped around its centre in a painted cream frame on a see-through background, without the model or Python', async () => {
    const dir = tempDir()
    // blue, with red stripes 40 px wide at the left and right edges: a centre crop shows no red
    const video = join(dir, 'room.mp4')
    execFileSync('ffmpeg', ['-n', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x2050A0:s=320x180:r=25:d=2', '-vf', 'drawbox=x=0:y=0:w=40:h=180:c=0xFF0000:t=fill,drawbox=x=280:y=0:w=40:h=180:c=0xFF0000:t=fill', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video])
    const python = writeFakePython(dir, { output: '', outputBytes: smallPng(30, 40) })

    const cutout = await createCutoutMaker({ VE_PYTHON: python, VE_CUTOUT_MODEL: join(dir, 'no-model.tflite') }).cutOut({ video, seconds: 1, face: undefined }, workFolderIn(tempDir()))

    expect(existsSync(join(dir, 'fake-python.args'))).toBe(false)
    expect(cutout.height).toBeGreaterThan(cutout.width)
    const pixels = decodePngRgba(readFileSync(cutout.path))
    expect([pixels.width, pixels.height]).toEqual([cutout.width, cutout.height])
    expect(pixels.alpha(0, 0)).toBe(0)
    const middle = Math.floor(cutout.height / 2)
    expect(deltaE(pixels.at(Math.floor(cutout.width / 2), middle), '#2050A0')).toBeLessThan(6)
    const row = Array.from({ length: cutout.width }, (_, x) => x).filter((x) => pixels.alpha(x, middle) === 255).map((x) => pixels.at(x, middle))
    expect(row.some((colour) => deltaE(colour, '#F7F0E1') < 6)).toBe(true)
    expect(row.filter((colour) => deltaE(colour, '#FF0000') < 30)).toEqual([])
  })

  it('when the helper sees no person (it prints nothing and exits 0), falls back to the framed photo of the frame instead of failing', async () => {
    const dir = tempDir()
    const video = join(dir, 'room.mp4')
    execFileSync('ffmpeg', ['-n', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x2050A0:s=320x180:r=25:d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video])
    const python = writeFakePython(dir, { output: '' })

    const cutout = await createCutoutMaker({ VE_PYTHON: python, VE_CUTOUT_MODEL: fakeCutoutModel(dir) }).cutOut({ video, seconds: 1, face }, workFolderIn(tempDir()))

    expect(existsSync(join(dir, 'fake-python.args'))).toBe(true)
    expect(cutout.height).toBeGreaterThan(cutout.width)
    const pixels = decodePngRgba(readFileSync(cutout.path))
    expect(pixels.alpha(0, 0)).toBe(0)
    expect(deltaE(pixels.at(Math.floor(cutout.width / 2), Math.floor(cutout.height / 2)), '#2050A0')).toBeLessThan(6)
  })

  it('only reads a video in inbox/: the raw clip is left byte for byte and nothing is written beside it', async () => {
    const dir = tempDir()
    const inbox = join(dir, 'inbox')
    mkdirSync(inbox)
    const video = makeVideoOnlyClip(inbox, 'raw.mp4', 2)
    const before = readFileSync(video)
    const python = writeFakePython(dir, { output: '', outputBytes: smallPng(30, 40) })
    const maker = createCutoutMaker({ VE_PYTHON: python, VE_CUTOUT_MODEL: fakeCutoutModel(dir) })

    await maker.cutOut({ video, seconds: 1, face }, workFolderIn(tempDir()))
    await maker.cutOut({ video, seconds: 1, face: undefined }, workFolderIn(tempDir()))

    expect(readdirSync(inbox)).toEqual(['raw.mp4'])
    expect(readFileSync(video).equals(before)).toBe(true)
  })
})
