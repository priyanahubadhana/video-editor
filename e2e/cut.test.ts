import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { rmSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { makeClip, makeTempDir, probeSeconds, probeStreamSeconds } from '../src/testing/make-clip.ts'

const cli = resolve(import.meta.dirname, '../src/cli.ts')
const frame = 1 / 25

function cut(cwd: string, clip: string, ...options: string[]) {
  return spawnSync('node', [cli, 'cut', clip, ...options], { cwd, encoding: 'utf8' })
}

describe('cut command end to end', () => {
  const dirs: string[] = []
  const tempDir = (): string => { const dir = makeTempDir('cut-e2e-'); dirs.push(dir); return dir }
  afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

  it('removes a 2 s pause: output length is the planned length within one frame, JSON lists the parts', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', [
      { kind: 'tone', seconds: 1 }, { kind: 'silence', seconds: 2 }, { kind: 'tone', seconds: 1 },
    ])

    const result = cut(dir, clip)

    expect(result.status, result.stderr).toBe(0)
    const list = JSON.parse(readFileSync(join(dir, 'out/talk.cut.json'), 'utf8'))
    expect(list.style).toBe('normal')
    expect(list.noiseDb).toBe(-35)
    expect(list.parts).toHaveLength(2)
    expect(list.parts[0].start).toBe(0)
    expect(list.parts[0].end).toBeCloseTo(1.12, 1)
    expect(list.parts[1].start).toBeCloseTo(2.88, 1)
    expect(list.parts[1].end).toBeCloseTo(4, 1)
    const planned = list.parts.reduce((sum: number, p: { start: number; end: number }) => sum + p.end - p.start, 0)
    expect(existsSync(join(dir, 'out/talk.cut.mp4'))).toBe(true)
    expect(Math.abs(probeSeconds(join(dir, 'out/talk.cut.mp4')) - planned)).toBeLessThanOrEqual(frame)
    expect(list.outputSeconds).toBeCloseTo(planned, 2)
  })

  it('prints source length, output length, percent removed, style and noise floor', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', [
      { kind: 'tone', seconds: 1 }, { kind: 'silence', seconds: 2 }, { kind: 'tone', seconds: 1 },
    ])

    const result = cut(dir, clip)

    expect(result.stdout.trim()).toBe('4.00 s -> 2.24 s (44% removed), style normal, noise floor -35 dB')
  })

  it('is frame accurate when the audio is longer than the video', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'long-audio.mp4', [
      { kind: 'tone', seconds: 1 }, { kind: 'silence', seconds: 2 }, { kind: 'tone', seconds: 3.5 },
    ], { videoSeconds: 6 })

    const result = cut(dir, clip)

    expect(result.status, result.stderr).toBe(0)
    const list = JSON.parse(readFileSync(join(dir, 'out/long-audio.cut.json'), 'utf8'))
    const output = join(dir, 'out/long-audio.cut.mp4')
    const video = probeStreamSeconds(output, 'v')
    const audio = probeStreamSeconds(output, 'a')
    expect(list.sourceSeconds).toBeCloseTo(6, 1)
    expect(Math.abs(video - audio)).toBeLessThanOrEqual(frame)
    expect(Math.abs(video - list.outputSeconds)).toBeLessThanOrEqual(frame)
  })

  it('calm keeps a 0.6 s pause that normal and punchy remove', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', [
      { kind: 'tone', seconds: 1 }, { kind: 'silence', seconds: 0.6 }, { kind: 'tone', seconds: 1 },
    ])
    // every run gets its own working dir, so each reads its own out/talk.cut.json
    const partCount = (style: string): number => {
      const runDir = tempDir()
      const result = cut(runDir, clip, '--style', style)
      expect(result.status, result.stderr).toBe(0)
      return JSON.parse(readFileSync(join(runDir, 'out/talk.cut.json'), 'utf8')).parts.length
    }

    expect(partCount('calm')).toBe(1)
    expect(partCount('normal')).toBe(2)
    expect(partCount('punchy')).toBe(2)
  })

  it('an unknown style stops with exit code 1 and lists the three styles', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', [{ kind: 'tone', seconds: 1 }])

    const result = cut(dir, clip, '--style', 'turbo')

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('turbo')
    expect(result.stderr).toContain('calm, normal, punchy')
    expect(existsSync(join(dir, 'out/talk.cut.mp4'))).toBe(false)
  })

  it('--noise -30 treats a quiet passage as silence and is saved in the cut list', () => {
    const dir = tempDir()
    // the middle tone peaks near -33 dB: speech at the default -35 dB, silence at -30 dB
    const clip = makeClip(dir, 'hum.mp4', [
      { kind: 'tone', seconds: 1 }, { kind: 'tone', seconds: 2, volume: 0.18 }, { kind: 'tone', seconds: 1 },
    ])
    const readList = (runDir: string) => JSON.parse(readFileSync(join(runDir, 'out/hum.cut.json'), 'utf8'))
    const defaultDir = tempDir()
    const noiseDir = tempDir()

    expect(cut(defaultDir, clip).status).toBe(0)
    expect(readList(defaultDir).parts).toHaveLength(1)
    expect(readList(defaultDir).noiseDb).toBe(-35)

    const result = cut(noiseDir, clip, '--noise', '-30')

    expect(result.status, result.stderr).toBe(0)
    expect(readList(noiseDir).parts).toHaveLength(2)
    expect(readList(noiseDir).noiseDb).toBe(-30)
  })

  describe('bad options stop with exit code 1, a plain message and no output', () => {
    const rejected = (options: string[], message: string): void => {
      const dir = tempDir()
      const clip = makeClip(dir, 'talk.mp4', [{ kind: 'tone', seconds: 1 }])

      const result = cut(dir, clip, ...options)

      expect(result.status).toBe(1)
      expect(result.stderr).toContain(message)
      expect(existsSync(join(dir, 'out/talk.cut.mp4'))).toBe(false)
    }

    it('--style with no value', () => rejected(['--style'], 'calm, normal, punchy'))
    it('--noise with no value', () => rejected(['--noise'], '--noise needs a number'))
    it('--noise with an empty value', () => rejected(['--noise', ''], '--noise needs a number'))
    it('--noise with a non-numeric value', () => rejected(['--noise', 'loud'], '--noise needs a number'))
    it('an unknown flag lists the valid flags', () => rejected(['--stlye', 'punchy'], '--style, --noise'))
  })
})
