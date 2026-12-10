import { existsSync, lutimesSync, mkdirSync, symlinkSync, writeFileSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { useTempDirs } from '../testing/run-cli.ts'
import { removeStaleTemp } from './stale-temp.ts'

const NOW = 2_000_000_000
const DAY = 86_400
/** Makes a folder `root/name` last touched `ageSeconds` before NOW. */
function folder(root: string, name: string, ageSeconds: number): string {
  const path = join(root, name)
  mkdirSync(path)
  utimesSync(path, NOW - ageSeconds, NOW - ageSeconds)
  return path
}

describe('removeStaleTemp', () => {
  const tempDir = useTempDirs('stale-temp-')

  it('removes our own captions-/zoom- folders older than a day, and leaves newer ones and other programs\' folders', () => {
    const root = tempDir()
    const oldCaptions = folder(root, 'captions-abc123', 2 * DAY)
    const oldZoom = folder(root, 'zoom-abc123', 3 * DAY)
    const recent = folder(root, 'captions-new', DAY - 60)
    const foreign = folder(root, 'photoshop-abc123', 30 * DAY)
    const lookalike = folder(root, 'zoomed-in-notes', 30 * DAY)

    const removed = removeStaleTemp(root, NOW)

    expect(removed.sort()).toEqual(['captions-abc123', 'zoom-abc123'])
    expect([oldCaptions, oldZoom].map(existsSync)).toEqual([false, false])
    expect([recent, foreign, lookalike].map(existsSync)).toEqual([true, true, true])
  })

  it('never follows or removes a link named like ours, even one that points at an old folder with files in it', () => {
    const root = tempDir()
    const protectedDir = folder(tempDir(), 'precious', 30 * DAY)
    writeFileSync(join(protectedDir, 'keep.txt'), 'owner data')
    const link = join(root, 'captions-link')
    symlinkSync(protectedDir, link, 'dir')
    lutimesSync(link, NOW - 30 * DAY, NOW - 30 * DAY)

    expect(removeStaleTemp(root, NOW)).toEqual([])

    expect(existsSync(join(protectedDir, 'keep.txt'))).toBe(true)
    expect(existsSync(link)).toBe(true)
  })

  it('removes a stale video-editor- work folder (every step\'s work folder since the R2 reshape)', () => {
    const root = tempDir()
    const oldWork = folder(root, 'video-editor-abc123', 2 * DAY)

    expect(removeStaleTemp(root, NOW)).toEqual(['video-editor-abc123'])
    expect(existsSync(oldWork)).toBe(false)
  })
})
