import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { useTempDirs } from '../testing/run-cli.ts'
import { listVideos } from './video-folder.ts'

describe('listVideos', () => {
  const tempDir = useTempDirs('video-folder-')

  it('gives the videos in the folder by name, leaving out other files, hidden ones, half-made ones and sub-folders', () => {
    const dir = tempDir()
    for (const name of ['b.MOV', 'a.mp4', 'c.mkv', 'notes.txt', 'style.json', '.d.mp4', 'e.partial.mp4']) writeFileSync(join(dir, name), 'x')
    mkdirSync(join(dir, 'f.mp4'))

    expect(listVideos(dir)).toEqual([join(dir, 'a.mp4'), join(dir, 'b.MOV'), join(dir, 'c.mkv')])
  })
})
