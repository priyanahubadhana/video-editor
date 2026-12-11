import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { realOutputFolder } from '../../adapters/output-folder.ts'
import { fakeCutoutMaker, fakeEnv, fakeFaceFinder, fakeFfmpeg, fakeTranscriber, oneFaceFrames } from '../../testing/fakes.ts'
import { spoken } from '../../testing/words.ts'
import { decodePng } from '../../testing/png-pixels.ts'
import { useTempDirs } from '../../testing/run-cli.ts'
import type { StepEnv } from '../step.ts'
import { UserError } from '../../domain/user-error.ts'
import { formatThumb, runThumb } from './thumb-command.ts'

describe('runThumb', () => {
  const tempDir = useTempDirs('thumb-')

  it('makes three 1280x720 thumbnails from the three picked moments, best first, plus the check picture, under 2 MB each', async () => {
    const out = join(tempDir(), 'out')
    const faceFinder = fakeFaceFinder(oneFaceFrames(20))
    const cutoutMaker = fakeCutoutMaker()
    const env: StepEnv = { ...fakeEnv({ output: realOutputFolder(out) }), faceFinder, cutoutMaker }

    const result = await runThumb('talk.mp4', { outDir: out, title: 'Claude edits my videos' }, env)

    expect(faceFinder.videos).toEqual(['talk.mp4'])
    // the face grows in later frames, so the last frame ranks first; picks are at least 3 s apart
    expect(cutoutMaker.frames.map((frame) => frame.seconds)).toEqual([9.5, 6.5, 3.5])
    expect(result.thumbnails).toEqual([1, 2, 3].map((n) => join(out, `talk.thumb.${n}.png`)))
    expect(result.checkPath).toBe(join(out, 'talk.thumb.check.png'))
    expect(result.title).toBe('Claude edits my videos')
    for (const path of result.thumbnails) {
      const png = readFileSync(path)
      expect(png.length).toBeLessThan(2 * 1024 * 1024)
      const pixels = decodePng(png)
      expect([pixels.width, pixels.height]).toEqual([1280, 720])
    }
    expect(readdirSync(out).sort()).toEqual(['talk.thumb.1.png', 'talk.thumb.2.png', 'talk.thumb.3.png', 'talk.thumb.check.png', 'talk.thumb.json'])
  }, 60_000)
})

describe('runThumb without a face', () => {
  const tempDir = useTempDirs('thumb-noface-')

  it('with no face in the video, uses the framed photo at a quarter, half and three quarters of the video, and says why', async () => {
    const out = join(tempDir(), 'out')
    const cutoutMaker = fakeCutoutMaker()
    const lines: string[] = []
    const env: StepEnv = { ...fakeEnv({ output: realOutputFolder(out), ffmpeg: fakeFfmpeg({ probe: () => ({ seconds: 20, fps: 25 }) }) }), faceFinder: fakeFaceFinder([]), cutoutMaker, log: (line) => { lines.push(line) } }

    const result = await runThumb('room.mp4', { outDir: out, title: 'Empty room' }, env)

    expect(cutoutMaker.frames).toEqual([5, 10, 15].map((seconds) => ({ video: 'room.mp4', seconds, face: undefined })))
    expect(result.thumbnails).toHaveLength(3)
    expect(lines).toContain('No face was found in the video, so no frame could be picked for the thumbnail. The thumbnails show the picture in a painted frame instead.')
  }, 60_000)
})

describe('runThumb title', () => {
  const tempDir = useTempDirs('thumb-title-')

  it('without --title, listens to the video and titles it with the 3 most-said words, in spoken order', async () => {
    const out = join(tempDir(), 'out')
    const heard = spoken(['Prompt', 'your', 'app.', 'Prompt', 'it', 'and', 'ship', 'it.', 'Ship', 'the', 'app.', 'Umm,', 'prompt.'])
    const env: StepEnv = { ...fakeEnv({ output: realOutputFolder(out), transcriber: fakeTranscriber(heard) }), faceFinder: fakeFaceFinder(oneFaceFrames(4)), cutoutMaker: fakeCutoutMaker() }

    const result = await runThumb('talk.mp4', { outDir: out }, env)

    expect(result.title).toBe('Prompt app ship')
    expect(JSON.parse(readFileSync(join(out, 'talk.thumb.json'), 'utf8')).title).toBe('Prompt app ship')
  }, 60_000)
})

describe('runThumb stopped', () => {
  const tempDir = useTempDirs('thumb-stop-')

  it('stops when the stop signal fires mid-way and leaves nothing half-made in the output folder', async () => {
    const out = join(tempDir(), 'out')
    const stop = new AbortController()
    const cutouts = fakeCutoutMaker()
    // the owner presses Ctrl+C while the second person is being cut out
    const cutoutMaker = { ...cutouts, cutOut: async (...args: Parameters<typeof cutouts.cutOut>) => { if (cutouts.frames.length === 1) stop.abort(); return cutouts.cutOut(...args) } }
    const env: StepEnv = { ...fakeEnv({ output: realOutputFolder(out), signal: stop.signal }), faceFinder: fakeFaceFinder(oneFaceFrames(20)), cutoutMaker }

    const failure = await runThumb('talk.mp4', { outDir: out, title: 'Stop me' }, env).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(Error)
    expect(cutouts.frames).toHaveLength(2)
    expect(readdirSync(out)).toEqual([])
  }, 60_000)
})

describe('runThumb twice', () => {
  const tempDir = useTempDirs('thumb-twice-')

  it('never overwrites: a second run into the same folder gets the next free name and leaves the first files as they were', async () => {
    const out = join(tempDir(), 'out')
    const run = (title: string): Promise<unknown> => runThumb('talk.mp4', { outDir: out, title }, { ...fakeEnv({ output: realOutputFolder(out) }), faceFinder: fakeFaceFinder(oneFaceFrames(20)), cutoutMaker: fakeCutoutMaker() })
    await run('First run')
    const first = readFileSync(join(out, 'talk.thumb.1.png'))

    await run('Second run')

    expect(readFileSync(join(out, 'talk.thumb.1.png')).equals(first)).toBe(true)
    expect(JSON.parse(readFileSync(join(out, 'talk.thumb.json'), 'utf8')).title).toBe('First run')
    expect(JSON.parse(readFileSync(join(out, 'talk.thumb-2.json'), 'utf8')).title).toBe('Second run')
    expect(readdirSync(out).filter((name) => name.startsWith('talk.thumb-2.')).sort()).toEqual(['talk.thumb-2.1.png', 'talk.thumb-2.2.png', 'talk.thumb-2.3.png', 'talk.thumb-2.check.png', 'talk.thumb-2.json'])
  }, 60_000)
})

describe('runThumb with a video of no known length', () => {
  const tempDir = useTempDirs('thumb-nolength-')

  it('with no face and no length from the probe, stops with a plain sentence and makes nothing', async () => {
    const out = join(tempDir(), 'out')
    const env: StepEnv = { ...fakeEnv({ output: realOutputFolder(out), ffmpeg: fakeFfmpeg({ probe: () => ({ seconds: Number.NaN, fps: 25 }) }) }), faceFinder: fakeFaceFinder([]), cutoutMaker: fakeCutoutMaker() }

    const failure = await runThumb('room.mp4', { outDir: out, title: 'Empty room' }, env).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(UserError)
    expect((failure as UserError).message).toBe('Could not tell how long room.mp4 is, so no moment could be taken for the thumbnails. Check that the video plays, or re-save it and try again.')
    expect(existsSync(out) ? readdirSync(out) : []).toEqual([])
  }, 60_000)

  it('a length of 0 s reads the same: no moment can be taken', async () => {
    const out = join(tempDir(), 'out')
    const env: StepEnv = { ...fakeEnv({ output: realOutputFolder(out), ffmpeg: fakeFfmpeg({ probe: () => ({ seconds: 0, fps: 25 }) }) }), faceFinder: fakeFaceFinder([]), cutoutMaker: fakeCutoutMaker() }

    const failure = await runThumb('room.mp4', { outDir: out, title: 'Empty room' }, env).catch((error: unknown) => error)

    expect((failure as UserError).message).toBe('Could not tell how long room.mp4 is, so no moment could be taken for the thumbnails. Check that the video plays, or re-save it and try again.')
    expect(existsSync(out) ? readdirSync(out) : []).toEqual([])
  }, 60_000)
})

describe('runThumb with fewer than three moments', () => {
  const tempDir = useTempDirs('thumb-few-')

  it('says which variants share a frame when the video has only two clear-face moments 3 s apart', async () => {
    const out = join(tempDir(), 'out')
    // 4 s of one face: the picks are 3.5 s and 0.5 s, so variant 3 goes back to the first moment
    const env: StepEnv = { ...fakeEnv({ output: realOutputFolder(out) }), faceFinder: fakeFaceFinder(oneFaceFrames(8)), cutoutMaker: fakeCutoutMaker() }

    const result = await runThumb('talk.mp4', { outDir: out, title: 'Short one' }, env)

    expect(formatThumb(result)).toBe(`Thumbnails for "Short one": ${result.thumbnails.join(', ')} (check picture: ${result.checkPath}). Variants 1 and 3 share a frame (3.5 s): the video has only 2 moments with a clear face at least 3 s apart.`)
  }, 60_000)
})
