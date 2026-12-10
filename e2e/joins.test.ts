import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SAMPLE_RATE, decodeAudio, peakAround } from '../src/testing/decode-audio.ts'
import { makeClip, probeStreamSeconds } from '../src/testing/make-clip.ts'
import { parseCutList } from '../src/domain/cut-list.ts'
import type { SpeechPart } from '../src/domain/speech-part.ts'
import { cut, useTempDirs } from '../src/testing/run-cli.ts'

function cutClip(dir: string, clip: string, name: string, ...options: string[]): { output: string; parts: readonly SpeechPart[] } {
  const result = cut(dir, clip, ...options)
  expect(result.status, result.stderr).toBe(0)
  const { parts } = parseCutList(readFileSync(join(dir, `out/${name}.cut.json`), 'utf8'))
  return { output: join(dir, `out/${name}.cut.mp4`), parts }
}

/** Output-clip times of every join, from the cut list. */
function joinTimes(parts: readonly SpeechPart[]): number[] {
  const times: number[] = []
  let elapsed = 0
  for (const part of parts.slice(0, -1)) { elapsed += part.end - part.start; times.push(elapsed) }
  return times
}

describe('smooth joins', () => {
  const tempDir = useTempDirs('joins-e2e-')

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

describe('audio stays on the picture across many joins', () => {
  const tempDir = useTempDirs('joins-drift-e2e-')

  it('at 29.97 fps with 20 parts, every part\'s audio starts where the cut list plans it (within 2 ms)', () => {
    const dir = tempDir()
    // 20 x (1.5 s tone + 1.5 s pause) = 60 s; every tone starts with a clear onset
    const pieces = Array.from({ length: 20 }, () => [
      { kind: 'tone' as const, seconds: 1.5 }, { kind: 'silence' as const, seconds: 1.5 },
    ]).flat()
    const clip = makeClip(dir, 'drift.mp4', pieces, { fps: '30000/1001' })

    const { output, parts } = cutClip(dir, clip, 'drift')

    expect(parts).toHaveLength(20)
    const samples = decodeAudio(output)
    const onsets: number[] = []
    for (let i = 0, quiet = SAMPLE_RATE; i < samples.length; i++) {
      if (Math.abs(samples[i] ?? 0) < 0.05) { quiet++; continue }
      if (quiet >= SAMPLE_RATE / 100) onsets.push(i / SAMPLE_RATE)
      quiet = 0
    }
    // the tone of piece k starts at 3k s in the raw clip; the cut list says where its part starts in the raw clip and in the output
    let planned = 0
    const expected = parts.map((part, k) => {
      const onset = planned + (3 * k - part.start)
      planned += part.end - part.start
      return onset
    })
    expect(onsets).toHaveLength(20)
    const worst = Math.max(...onsets.map((onset, k) => Math.abs(onset - (expected[k] ?? 0))))
    expect(worst).toBeLessThan(0.002)
  }, 120_000)
})
