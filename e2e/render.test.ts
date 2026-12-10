import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseCutList } from '../src/cut-list.ts'
import { makeClip, probeStreamSeconds } from '../src/testing/make-clip.ts'
import { cut, useTempDirs } from '../src/testing/run-cli.ts'

describe('rendering (end to end)', () => {
  const tempDir = useTempDirs('render-e2e-')

  it('with 11 parts, video and audio are each within one frame of the planned length', () => {
    const dir = tempDir()
    const pieces = Array.from({ length: 10 }, () => [
      { kind: 'tone' as const, seconds: 0.7 }, { kind: 'silence' as const, seconds: 1 },
    ]).flat().concat({ kind: 'tone' as const, seconds: 0.7 })
    const clip = makeClip(dir, 'many.mp4', pieces)

    const result = cut(dir, clip)

    expect(result.status, result.stderr).toBe(0)
    const list = parseCutList(readFileSync(join(dir, 'out/many.cut.json'), 'utf8'))
    const output = join(dir, 'out/many.cut.mp4')
    expect(list.parts).toHaveLength(11)
    expect(Math.abs(probeStreamSeconds(output, 'v') - list.outputSeconds)).toBeLessThan(1 / 25)
    expect(Math.abs(probeStreamSeconds(output, 'a') - list.outputSeconds)).toBeLessThan(1 / 25)
  })
})
