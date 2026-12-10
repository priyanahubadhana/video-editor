import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { UserError } from '../domain/user-error.ts'
import { useTempDirs } from '../testing/run-cli.ts'
import { listVideos, readVideoFolder } from './video-folder.ts'

describe('listVideos', () => {
  const tempDir = useTempDirs('video-folder-')

  it('gives the videos in the folder by name, leaving out other files, hidden ones, half-made ones and sub-folders', () => {
    const dir = tempDir()
    for (const name of ['b.MOV', 'a.mp4', 'c.mkv', 'notes.txt', 'style.json', '.d.mp4', 'e.partial.mp4']) writeFileSync(join(dir, name), 'x')
    mkdirSync(join(dir, 'f.mp4'))

    expect(listVideos(dir)).toEqual([join(dir, 'a.mp4'), join(dir, 'b.MOV'), join(dir, 'c.mkv')])
  })

  it('says plainly (exit 1) when the folder is missing, is a file, or holds no video', () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'clip.mp4'), 'x')
    mkdirSync(join(dir, 'empty'))
    const messages = [join(dir, 'nope'), join(dir, 'clip.mp4'), join(dir, 'empty')].map((folder) => {
      try { listVideos(folder) } catch (error) { return error instanceof UserError ? [error.exitCode, error.message] : String(error) }
      return 'no error'
    })

    expect(messages).toEqual([
      [1, `I cannot read the folder ${join(dir, 'nope')}. Check the path.`],
      [1, `I cannot read the folder ${join(dir, 'clip.mp4')}. Check the path.`],
      [1, `${join(dir, 'empty')} has no videos to learn from (.mp4, .mov, .m4v, .mkv, .webm or .avi).`],
    ])
  })

  it('skips a link to a video that is not there, and names it with a plain reason', () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'a.mp4'), 'x')
    symlinkSync(join(dir, 'moved-away.mp4'), join(dir, 'gone.mp4'))

    expect(readVideoFolder(dir)).toEqual({ videos: [join(dir, 'a.mp4')], skipped: [{ name: 'gone.mp4', reason: 'a link to a file that is not there' }] })
  })

  it('skips a link that points back to itself (a loop), saying so, not that it may not be read', () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'a.mp4'), 'x')
    symlinkSync(join(dir, 'loop.mp4'), join(dir, 'loop.mp4'))

    expect(readVideoFolder(dir).skipped).toEqual([{ name: 'loop.mp4', reason: 'a link that points back to itself' }])
  })

  it('skips a link to a folder that is named like a video, saying so', () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'a.mp4'), 'x')
    mkdirSync(join(dir, 'clips'))
    symlinkSync(join(dir, 'clips'), join(dir, 'b.mp4'))

    expect(readVideoFolder(dir).skipped).toEqual([{ name: 'b.mp4', reason: 'a link to a folder, not a video' }])
  })
})
