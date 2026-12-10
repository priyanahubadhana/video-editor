import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeClip, probeStreamSeconds } from '../src/testing/make-clip.ts'
import { cut, useTempDirs, zoom } from '../src/testing/run-cli.ts'

const pause = [{ kind: 'tone', seconds: 2 }, { kind: 'silence', seconds: 2 }, { kind: 'tone', seconds: 2 }] as const

describe('zoom command (end to end)', () => {
  const tempDir = useTempDirs('zoom-e2e-')

  it('zooms the cut video next to its cut list into .zoom.mp4 and .zoom.json, keeping the length', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', pause)
    expect(cut(dir, clip).status).toBe(0)

    const result = zoom(dir, join(dir, 'out/talk.cut.mp4'))

    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('talk.cut.zoom.mp4')
    expect(readdirSync(join(dir, 'out')).sort()).toEqual(['talk.cut.json', 'talk.cut.mp4', 'talk.cut.zoom.json', 'talk.cut.zoom.mp4'])
    const saved = JSON.parse(readFileSync(join(dir, 'out/talk.cut.zoom.json'), 'utf8')) as { segments: unknown[] }
    expect(saved.segments).toHaveLength(2)
    expect(probeStreamSeconds(join(dir, 'out/talk.cut.zoom.mp4'), 'v')).toBeCloseTo(probeStreamSeconds(join(dir, 'out/talk.cut.mp4'), 'v'), 6)
    expect(existsSync(join(dir, 'out/talk.cut.zoom.partial.mp4'))).toBe(false)
  })
})
