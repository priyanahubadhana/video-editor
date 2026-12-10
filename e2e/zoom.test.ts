import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseCutList } from '../src/domain/cut-list.ts'
import { BOX_SIZE, BOX_SOURCE, boxPlaces } from '../src/testing/box-clip.ts'
import { makeClip, probeStreamSeconds } from '../src/testing/make-clip.ts'
import { cliPath, cut, useTempDirs, zoom } from '../src/testing/run-cli.ts'

const sha = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex')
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
    const saved = JSON.parse(readFileSync(join(dir, 'out/talk.cut.zoom.json'), 'utf8')) as { stretches: unknown[] }
    expect(saved.stretches).toHaveLength(2)
    expect(probeStreamSeconds(join(dir, 'out/talk.cut.zoom.mp4'), 'v')).toBeCloseTo(probeStreamSeconds(join(dir, 'out/talk.cut.mp4'), 'v'), 6)
    expect(existsSync(join(dir, 'out/talk.cut.zoom.partial.mp4'))).toBe(false)
  })

  it('cut then zoom: the picture changes zoom on the frames where the cut list says the parts join, and on no other frame', () => {
    const dir = tempDir()
    const talk = [
      { kind: 'tone', seconds: 1.5 }, { kind: 'silence', seconds: 2 }, { kind: 'tone', seconds: 1.5 },
      { kind: 'silence', seconds: 2 }, { kind: 'tone', seconds: 1.5 },
    ] as const
    const clip = makeClip(dir, 'talk.mp4', talk, { videoSource: BOX_SOURCE })
    expect(cut(dir, clip).status).toBe(0)
    const { parts } = parseCutList(readFileSync(join(dir, 'out/talk.cut.json'), 'utf8'))
    expect(parts).toHaveLength(3)

    expect(zoom(dir, join(dir, 'out/talk.cut.mp4'), '--strength', '1.3').status).toBe(0)

    // the second part is the only zoomed one: from the frame where the first part ends to the frame where the second does
    const frames = (parts: readonly { start: number; end: number }[]): number => Math.round(25 * parts.reduce((sum, part) => sum + part.end - part.start, 0))
    const zoomStart = frames(parts.slice(0, 1))
    const zoomEnd = frames(parts.slice(0, 2))
    const zoomed = boxPlaces(join(dir, 'out/talk.cut.zoom.mp4')).map((box) => box.width > BOX_SIZE * 1.15)
    expect(zoomed).toEqual(Array.from({ length: frames(parts) }, (_, frame) => frame >= zoomStart && frame < zoomEnd))
  })

  it('running twice writes .zoom.mp4 and .zoom-2.mp4 and leaves the first file unchanged', () => {
    const dir = tempDir()
    expect(cut(dir, makeClip(dir, 'talk.mp4', pause)).status).toBe(0)
    const video = join(dir, 'out/talk.cut.mp4')

    expect(zoom(dir, video).status).toBe(0)
    const firstHash = sha(join(dir, 'out/talk.cut.zoom.mp4'))
    const firstJson = readFileSync(join(dir, 'out/talk.cut.zoom.json'), 'utf8')
    expect(zoom(dir, video).status).toBe(0)

    expect(readdirSync(join(dir, 'out')).sort()).toEqual([
      'talk.cut.json', 'talk.cut.mp4', 'talk.cut.zoom-2.json', 'talk.cut.zoom-2.mp4', 'talk.cut.zoom.json', 'talk.cut.zoom.mp4',
    ])
    expect(sha(join(dir, 'out/talk.cut.zoom.mp4'))).toBe(firstHash)
    expect(readFileSync(join(dir, 'out/talk.cut.zoom.json'), 'utf8')).toBe(firstJson)
  })

  it('three concurrent runs each succeed and leave three distinct mp4 + json pairs', async () => {
    const dir = tempDir()
    expect(cut(dir, makeClip(dir, 'talk.mp4', pause)).status).toBe(0)
    const video = join(dir, 'out/talk.cut.mp4')
    const run = () => new Promise<number | null>((done) => {
      spawn(process.execPath, [cliPath, 'zoom', video], { cwd: dir, stdio: 'ignore' }).on('close', done)
    })

    const codes = await Promise.all([run(), run(), run()])

    expect(codes).toEqual([0, 0, 0])
    const made = readdirSync(join(dir, 'out')).filter((name) => name.includes('.zoom')).sort()
    expect(made).toEqual(['talk.cut.zoom-2.json', 'talk.cut.zoom-2.mp4', 'talk.cut.zoom-3.json', 'talk.cut.zoom-3.mp4', 'talk.cut.zoom.json', 'talk.cut.zoom.mp4'])
    for (const name of ['talk.cut.zoom', 'talk.cut.zoom-2', 'talk.cut.zoom-3']) {
      expect(probeStreamSeconds(join(dir, `out/${name}.mp4`), 'v')).toBeGreaterThan(0)
    }
  })
})
