import { mkdirSync, readdirSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { VideoMeasures } from '../domain/learn-style.ts'
import { useTempDirs } from '../testing/run-cli.ts'
import { fileMeasureCache } from './measure-cache.ts'

const MEASURES: VideoMeasures = { name: 'a.mp4', seconds: 30, cutPauses: [0.4, 0.4], shotChanges: 3, punches: [1.06], words: 80, lufs: -14, absent: ['captions'] }

describe('fileMeasureCache', () => {
  const tempDir = useTempDirs('measure-cache-')

  /** A folder with a.mp4 in it, and a cache folder beside it. */
  function setup(): { readonly video: string; readonly cacheDir: string } {
    const dir = tempDir()
    const video = join(dir, 'a.mp4')
    writeFileSync(video, 'video bytes')
    utimesSync(video, 1_700_000_000, 1_700_000_000)
    return { video, cacheDir: join(dir, 'cache') }
  }

  it('gives back, in a later run, the measures kept for a video that has not changed', () => {
    const { video, cacheDir } = setup()
    fileMeasureCache(cacheDir, () => 'ffmpeg 7.1').write(video, MEASURES)

    expect(fileMeasureCache(cacheDir, () => 'ffmpeg 7.1').read(video)).toEqual(MEASURES)
  })

  it('measures again a video that changed (other size or time) or was measured by another ffmpeg', () => {
    const { video, cacheDir } = setup()
    fileMeasureCache(cacheDir, () => 'ffmpeg 7.1').write(video, MEASURES)
    const otherTool = fileMeasureCache(cacheDir, () => 'ffmpeg 8.0').read(video)
    writeFileSync(video, 'other video bytes')
    utimesSync(video, 1_700_000_000, 1_700_000_000)

    expect([otherTool, fileMeasureCache(cacheDir, () => 'ffmpeg 7.1').read(video)]).toEqual([undefined, undefined])
  })

  it('writes nothing through a cache folder that is a link (to an inbox, say), and still works without it', () => {
    const { video, cacheDir } = setup()
    const inbox = join(tempDir(), 'inbox')
    mkdirSync(inbox)
    symlinkSync(inbox, cacheDir)
    const cache = fileMeasureCache(cacheDir, () => 'ffmpeg 7.1')

    cache.write(video, MEASURES)

    expect([readdirSync(inbox), cache.read(video)]).toEqual([[], undefined])
  })

  it('keeps one file, never overwritten, when two caches keep the same video one after the other', async () => {
    const { video, cacheDir } = setup()
    const first = fileMeasureCache(cacheDir, () => 'ffmpeg 7.1')
    const second = fileMeasureCache(cacheDir, () => 'ffmpeg 7.1')

    await Promise.all([async () => first.write(video, MEASURES), async () => second.write(video, { ...MEASURES, words: 81 })].map((write) => write()))

    expect([readdirSync(cacheDir).length, first.read(video)]).toEqual([1, MEASURES])
  })
})

