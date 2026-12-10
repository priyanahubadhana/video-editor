import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeClip, makeTempDir, probeSeconds } from '../src/testing/make-clip.ts'

const cli = resolve(import.meta.dirname, '../src/cli.ts')
const frame = 1 / 25

function cut(cwd: string, clip: string) {
  return spawnSync('node', [cli, 'cut', clip], { cwd, encoding: 'utf8' })
}

describe('cut command end to end', () => {
  it('removes a 2 s pause: output length is the planned length within one frame, JSON lists the parts', () => {
    const dir = makeTempDir('cut-e2e-')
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

  it('prints source length, output length and percent removed', () => {
    const dir = makeTempDir('cut-e2e-')
    const clip = makeClip(dir, 'talk.mp4', [
      { kind: 'tone', seconds: 1 }, { kind: 'silence', seconds: 2 }, { kind: 'tone', seconds: 1 },
    ])

    const result = cut(dir, clip)

    expect(result.stdout.trim()).toBe('4.00 s -> 2.24 s (44% removed)')
  })
})
