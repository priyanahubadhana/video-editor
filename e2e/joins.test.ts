import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SAMPLE_RATE, decodeAudio, peakAround } from '../src/testing/decode-audio.ts'
import { makeClip, makeTempDir, probeStreamSeconds } from '../src/testing/make-clip.ts'

const cli = resolve(import.meta.dirname, '../src/cli.ts')

interface Part { start: number; end: number }

function cutClip(dir: string, clip: string, name: string, ...options: string[]): { output: string; parts: Part[] } {
  const result = spawnSync('node', [cli, 'cut', clip, ...options], { cwd: dir, encoding: 'utf8' })
  expect(result.status, result.stderr).toBe(0)
  const parts: Part[] = JSON.parse(readFileSync(join(dir, `out/${name}.cut.json`), 'utf8')).parts
  return { output: join(dir, `out/${name}.cut.mp4`), parts }
}

/** Output-clip times of every join, from the cut list. */
function joinTimes(parts: readonly Part[]): number[] {
  const times: number[] = []
  let elapsed = 0
  for (const part of parts.slice(0, -1)) { elapsed += part.end - part.start; times.push(elapsed) }
  return times
}

describe('smooth joins', () => {
  const dirs: string[] = []
  const tempDir = (): string => { const dir = makeTempDir('joins-e2e-'); dirs.push(dir); return dir }
  afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

  it('audio within 2 ms of a join is near zero (no click)', () => {
    const dir = tempDir()
    // padding keeps real silence at the cut points, so use a quiet hum (-18 dB) as the "pause":
    // at --noise -15 it counts as silence, yet it is audible right at the join
    const clip = makeClip(dir, 'talk.mp4', [
      { kind: 'tone', seconds: 1, volume: 4 }, { kind: 'tone', seconds: 2 }, { kind: 'tone', seconds: 1, volume: 4 },
    ])

    const { output, parts } = cutClip(dir, clip, 'talk', '--noise', '-15')

    const samples = decodeAudio(output)
    const [join1] = joinTimes(parts)
    expect(parts).toHaveLength(2)
    // the hum peaks at 0.125; unfaded it is at full level right up to the join
    expect(peakAround(samples, join1 ?? 0, 0.002)).toBeLessThan(0.03)
  })

  it('with 10 joins, audio and video lengths differ by less than one frame', () => {
    const dir = tempDir()
    const pieces = Array.from({ length: 10 }, () => [
      { kind: 'tone' as const, seconds: 0.7 }, { kind: 'silence' as const, seconds: 1 },
    ]).flat().concat({ kind: 'tone' as const, seconds: 0.7 })
    const clip = makeClip(dir, 'many.mp4', pieces)

    const { output, parts } = cutClip(dir, clip, 'many')

    expect(parts).toHaveLength(11)
    expect(Math.abs(probeStreamSeconds(output, 'v') - probeStreamSeconds(output, 'a'))).toBeLessThan(1 / 25)
  })

  it('the first 10 ms and last 10 ms of the output are not faded', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', [
      { kind: 'tone', seconds: 1 }, { kind: 'silence', seconds: 2 }, { kind: 'tone', seconds: 1 },
    ])

    const { output } = cutClip(dir, clip, 'talk')

    const samples = decodeAudio(output)
    const end = samples.length / SAMPLE_RATE
    // the tone peaks at 0.125; a 10 ms fade holds the outermost 2 ms under 20% of that
    expect(peakAround(samples, 0.001, 0.001)).toBeGreaterThan(0.1)
    expect(peakAround(samples, end - 0.001, 0.001)).toBeGreaterThan(0.1)
  })
})
