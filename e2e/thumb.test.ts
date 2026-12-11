import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BRAND } from '../src/domain/brand-art.ts'
import { deltaE, type HexColour } from '../src/domain/colour.ts'
import { makeFaceClip, realFaceEnv } from '../src/testing/face-clip.ts'
import { decodePng } from '../src/testing/png-pixels.ts'
import { runCli, useTempDirs } from '../src/testing/run-cli.ts'

const sha = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex')

/** The farthest any pixel of the bottom-right 140x60 is from the wash colour (the wash's own grain reaches about 13). */
function cornerDistance(png: Buffer, wash: HexColour): number {
  const pixels = decodePng(png)
  let worst = 0
  for (let row = 660; row < 720; row++) for (let column = 1140; column < 1280; column++) worst = Math.max(worst, deltaE(pixels.at(column, row), wash))
  return worst
}

// Real MediaPipe (face model and selfie segmenter in models/) on a clip built from the public-domain portrait, through the real CLI.
describe('thumb command end to end', () => {
  const tempDir = useTempDirs('thumb-e2e-')

  it('writes three 1280x720 thumbnails under 2 MB with the time-stamp corner plain wash, and the check picture; the raw clip is only read', () => {
    const dir = tempDir()
    mkdirSync(join(dir, 'inbox'))
    const video = makeFaceClip(join(dir, 'inbox'), 'talk.mp4', ['sharp', 'small-left', 'blurred'], 3)
    const before = sha(video)

    const result = runCli(['thumb', video, '--title', 'Debug like Hopper'], { cwd: dir, env: { ...process.env, ...realFaceEnv() } })

    expect(result.status, result.stderr).toBe(0)
    const out = join(dir, 'out')
    expect(readdirSync(out).sort()).toEqual(['talk.thumb.1.png', 'talk.thumb.2.png', 'talk.thumb.3.png', 'talk.thumb.check.png', 'talk.thumb.json'])
    for (const [n, wash] of [[1, BRAND.lavender], [2, BRAND.pink], [3, BRAND.pink]] as const) {
      const png = readFileSync(join(out, `talk.thumb.${n}.png`))
      expect(png.length).toBeLessThan(2 * 1024 * 1024)
      const pixels = decodePng(png)
      expect([pixels.width, pixels.height]).toEqual([1280, 720])
      expect(cornerDistance(png, wash)).toBeLessThan(18)
    }
    expect(decodePng(readFileSync(join(out, 'talk.thumb.check.png'))).width).toBeGreaterThan(1280)
    expect(result.stdout).toContain('Thumbnails for "Debug like Hopper"')
    expect(readdirSync(join(dir, 'inbox'))).toEqual(['talk.mp4'])
    expect(sha(video)).toBe(before)
  }, 120_000)

  it('a grainy clip still gives thumbnails under 2,000,000 bytes (YouTube\'s limit), saved with no alpha channel', () => {
    const dir = tempDir()
    const video = makeFaceClip(dir, 'grainy.mp4', ['grainy'], 3)

    const result = runCli(['thumb', video, '--title', 'Debug like Hopper'], { cwd: dir, env: { ...process.env, ...realFaceEnv() } })

    expect(result.status, result.stderr).toBe(0)
    for (const name of ['grainy.thumb.1.png', 'grainy.thumb.2.png', 'grainy.thumb.3.png', 'grainy.thumb.check.png']) {
      const png = readFileSync(join(dir, 'out', name))
      expect(png.length, name).toBeLessThan(2_000_000)
      // the PNG colour type: 2 full colour or 3 a palette, never 6 (with an alpha channel YouTube does not use)
      expect([2, 3], name).toContain(png.readUInt8(25))
    }
  }, 120_000)
})
