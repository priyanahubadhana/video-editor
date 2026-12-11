import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writeFakePython, writeHangingPython } from '../testing/fake-transcriber.ts'
import { waitForFile } from '../testing/wait-for-file.ts'
import { makeVideoOnlyClip } from '../testing/make-clip.ts'
import { useTempDirs } from '../testing/run-cli.ts'
import { SetupError, UserError } from '../domain/user-error.ts'
import { createFaceFinder } from './face-finder.ts'

/** A file standing in for the face model (the fake interpreter never reads it). */
const fakeFaceModel = (dir: string): string => {
  const model = join(dir, 'face.tflite')
  writeFileSync(model, 'not a model')
  return model
}

const oneFace = { box: { x: 10, y: 20, width: 30, height: 30 }, leftEye: { x: 30, y: 30 }, rightEye: { x: 20, y: 30 }, sharpness: 5 }

describe('createFaceFinder', () => {
  const tempDir = useTempDirs('face-finder-')

  it('pipes frames sampled every 0.5 s into scripts/find-faces.py (run with VE_PYTHON and the model in VE_FACE_MODEL) and times the frames it reads back', async () => {
    const dir = tempDir()
    const video = makeVideoOnlyClip(dir, 'clip.mp4', 2)
    const seen = [{ width: 320, height: 180, faces: [] }, { width: 320, height: 180, faces: [oneFace] }, { width: 320, height: 180, faces: [] }, { width: 320, height: 180, faces: [] }]
    const python = writeFakePython(dir, { output: JSON.stringify(seen) })
    const model = fakeFaceModel(dir)

    const frames = await createFaceFinder({ VE_PYTHON: python, VE_FACE_MODEL: model }).findFaces(video)

    expect(frames).toEqual(seen.map((frame, i) => ({ seconds: i * 0.5, ...frame })))
    const args = JSON.parse(readFileSync(join(dir, 'fake-python.args'), 'utf8')) as string[]
    expect(args[0]).toMatch(/scripts[\\/]find-faces\.py$/)
    expect(args.slice(1)).toEqual([model])
    const stdin = readFileSync(join(dir, 'fake-python.stdin')).toString('latin1')
    expect(stdin.match(/P6\s+320\s+180\s+255\s/g)).toHaveLength(4)
  })

  it('says in one plain sentence (exit 2) that the face model is missing and how to get it, before running anything', async () => {
    const dir = tempDir()
    const video = makeVideoOnlyClip(dir, 'clip.mp4', 1)
    const python = writeFakePython(dir, { output: '[]' })
    const model = join(dir, 'blaze_face_short_range.tflite')

    const failure = await createFaceFinder({ VE_PYTHON: python, VE_FACE_MODEL: model }).findFaces(video).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(SetupError)
    expect((failure as SetupError).exitCode).toBe(2)
    expect((failure as SetupError).message).toBe(`The face model file is missing (${model}). Get it with: node scripts/fetch-face-model.mjs (it downloads blaze_face_short_range.tflite into the models folder), or set VE_FACE_MODEL to where it is.`)
    expect(existsSync(join(dir, 'fake-python.args'))).toBe(false)
  })

  it('says in one plain sentence (exit 2) that Python is missing, naming what it looked for and how to install MediaPipe', async () => {
    const dir = tempDir()
    const video = makeVideoOnlyClip(dir, 'clip.mp4', 1)
    const python = join(dir, 'no-such-python')

    const failure = await createFaceFinder({ VE_PYTHON: python, VE_FACE_MODEL: fakeFaceModel(dir) }).findFaces(video).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(SetupError)
    expect((failure as SetupError).message).toBe(`Python was not found (${python}). Install Python 3 and then run: pip install mediapipe. Or set VE_PYTHON to the Python that has it.`)
  })

  it('says in one plain sentence (exit 2) that MediaPipe is not installed, with the pip command', async () => {
    const dir = tempDir()
    const video = makeVideoOnlyClip(dir, 'clip.mp4', 1)
    const python = writeFakePython(dir, { output: '', exitCode: 1, stderr: "Traceback (most recent call last):\nModuleNotFoundError: No module named 'mediapipe'\n" })

    const failure = await createFaceFinder({ VE_PYTHON: python, VE_FACE_MODEL: fakeFaceModel(dir) }).findFaces(video).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(UserError)
    expect((failure as UserError).exitCode).toBe(2)
    expect((failure as UserError).message).toBe('MediaPipe is not installed. Install it with: pip install mediapipe')
  })

  it('says plainly (exit 2) that the OpenGL ES libraries MediaPipe loads on Linux are missing, and how to install them', async () => {
    const dir = tempDir()
    const video = makeVideoOnlyClip(dir, 'clip.mp4', 1)
    const python = writeFakePython(dir, { output: '', exitCode: 1, stderr: 'OSError: libEGL.so.1: cannot open shared object file: No such file or directory\n' })

    const failure = await createFaceFinder({ VE_PYTHON: python, VE_FACE_MODEL: fakeFaceModel(dir) }).findFaces(video).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(UserError)
    expect((failure as UserError).exitCode).toBe(2)
    expect((failure as UserError).message).toBe('MediaPipe needs the OpenGL ES libraries (libEGL, libGLESv2), which this computer is missing. On Ubuntu or Debian: sudo apt install libegl1 libgles2')
  })

  it('check runs the helper with --check and the model, giving it no frames', async () => {
    const dir = tempDir()
    const python = writeFakePython(dir, { output: '' })
    const model = fakeFaceModel(dir)

    await createFaceFinder({ VE_PYTHON: python, VE_FACE_MODEL: model }).check()

    expect(existsSync(join(dir, 'fake-python.args'))).toBe(true)
    expect(JSON.parse(readFileSync(join(dir, 'fake-python.args'), 'utf8'))).toEqual([expect.stringMatching(/find-faces\.py$/), '--check', model])
    expect(readFileSync(join(dir, 'fake-python.stdin'), 'utf8')).toBe('')
  })

  it('check turns a helper that cannot load MediaPipe into a SetupError (this machine, not a video)', async () => {
    const dir = tempDir()
    const python = writeFakePython(dir, { output: '', exitCode: 1, stderr: "ModuleNotFoundError: No module named 'mediapipe'\n" })

    const failure = await createFaceFinder({ VE_PYTHON: python, VE_FACE_MODEL: fakeFaceModel(dir) }).check().catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(SetupError)
    expect((failure as SetupError).message).toBe('MediaPipe is not installed. Install it with: pip install mediapipe')
  })

  it('says plainly (exit 2) that ffmpeg could not read a video that is not one', async () => {
    const dir = tempDir()
    const video = join(dir, 'notes.mp4')
    writeFileSync(video, 'not a video')
    const python = writeFakePython(dir, { output: '[]' })

    const failure = await createFaceFinder({ VE_PYTHON: python, VE_FACE_MODEL: fakeFaceModel(dir) }).findFaces(video).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(UserError)
    expect((failure as UserError).exitCode).toBe(2)
    expect((failure as UserError).message).toBe(`ffmpeg could not read the video ${video}.`)
  })

  it('stops the helper when the stop signal fires, and says it was stopped', async () => {
    const dir = tempDir()
    const video = makeVideoOnlyClip(dir, 'clip.mp4', 2)
    const python = writeHangingPython(dir)
    const stop = new AbortController()

    const finding = createFaceFinder({ VE_PYTHON: python, VE_FACE_MODEL: fakeFaceModel(dir) }).findFaces(video, stop.signal).catch((error: unknown) => error)
    await waitForFile(join(dir, 'hanging.pid'))
    stop.abort()
    const failure = await finding

    expect(failure).toBeInstanceOf(UserError)
    expect((failure as UserError).message).toBe('Looking for faces was stopped before it finished.')
    const pid = Number(readFileSync(join(dir, 'hanging.pid'), 'utf8'))
    expect(() => process.kill(pid, 0)).toThrow()
  })

  it('reports a helper that fails before reading its frames instead of waiting for ffmpeg forever', async () => {
    const dir = tempDir()
    const video = makeVideoOnlyClip(dir, 'clip.mp4', 2)
    const python = writeFakePython(dir, { output: '', exitCode: 1, stderr: "ModuleNotFoundError: No module named 'mediapipe'\n", readsStdin: false })

    const failure = await createFaceFinder({ VE_PYTHON: python, VE_FACE_MODEL: fakeFaceModel(dir) }).findFaces(video).catch((error: unknown) => error)

    expect((failure as UserError).message).toBe('MediaPipe is not installed. Install it with: pip install mediapipe')
  }, 20_000)
})
