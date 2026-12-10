import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { makeLongClip, makeTempDir } from '../src/testing/make-clip.ts'
import { runMeasuringFfmpegMemory } from '../src/testing/measure-memory.ts'
import { cliPath } from '../src/testing/run-cli.ts'

const onLinux = process.platform === 'linux'

describe.skipIf(!onLinux)('cutting real-size footage (needs /proc to measure memory)', () => {
  let dir = ''
  let clip = ''

  beforeAll(() => {
    dir = makeTempDir('cut-scale-')
    // 2 minutes of 1080p: 40 talking stretches of 2 s, each followed by a 1 s pause
    const pieces = Array.from({ length: 40 }, () => [
      { kind: 'tone' as const, seconds: 2 }, { kind: 'silence' as const, seconds: 1 },
    ]).flat()
    clip = makeLongClip(dir, 'long.mp4', pieces, { width: 1920, height: 1080 })
  }, 240_000)

  afterAll(() => { rmSync(dir, { recursive: true, force: true }) })

  it('cutting 40 parts out of a 2 minute 1080p clip keeps ffmpeg under 1 GB', async () => {
    const run = await runMeasuringFfmpegMemory(process.execPath, [cliPath, 'cut', clip], dir, dir)

    expect(run.status, run.stderr).toBe(0)
    expect(run.peakFfmpegMegabytes).toBeGreaterThan(20)
    expect(run.peakFfmpegMegabytes).toBeLessThan(1024)
  }, 300_000)
})
