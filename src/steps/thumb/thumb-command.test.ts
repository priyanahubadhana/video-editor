import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { realOutputFolder } from '../../adapters/output-folder.ts'
import { fakeCutoutMaker, fakeEnv, fakeFaceFinder, oneFaceFrames } from '../../testing/fakes.ts'
import { decodePng } from '../../testing/png-pixels.ts'
import { useTempDirs } from '../../testing/run-cli.ts'
import type { StepEnv } from '../step.ts'
import { runThumb } from './thumb-command.ts'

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
