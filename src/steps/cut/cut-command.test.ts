import { existsSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { realOutputFolder } from '../../adapters/output-folder.ts'
import { useTempDirs } from '../../testing/run-cli.ts'
import type { CutList } from '../../domain/cut-list.ts'
import { runCut } from './cut-command.ts'
import { UserError } from '../../domain/user-error.ts'
import { NORMAL_SETTINGS } from './settings.ts'
import { fakeFfmpeg, fakeOutputFolder, fakeEnv } from '../../testing/fakes.ts'

describe('runCut with fakes', () => {
  it('renders the kept parts to the claimed name and saves the cut list', async () => {
    const output = fakeOutputFolder<CutList>()
    const rendered: string[] = []
    const ffmpeg = fakeFfmpeg({ render: async (_clip, _parts, path) => { rendered.push(path) } })

    const result = await runCut('inbox/talk.mp4', { settings: NORMAL_SETTINGS, outDir: 'out' }, fakeEnv({ output, ffmpeg }))

    expect(result.list.outputSeconds).toBeCloseTo(2.24, 6)
    expect(result.videoPath).toBe('/fake/talk.cut.mp4')
    expect(result.listPath).toBe('/fake/talk.cut.json')
    expect(result.nothingToCut).toBe(false)
    expect(rendered).toEqual(['/fake/talk.cut.mp4'])
    expect(output.events).toEqual(['assertWritable', 'claim talk', 'commit'])
    expect(output.saved[0]?.parts).toEqual([{ start: 0, end: 1.12 }, { start: 2.88, end: 4 }])
  })

  it('gives the claimed name back when the render fails', async () => {
    const output = fakeOutputFolder()
    const ffmpeg = fakeFfmpeg({ render: () => { throw new UserError('ffmpeg failed', 2) } })

    await expect(runCut('talk.mp4', { settings: NORMAL_SETTINGS, outDir: 'out' }, fakeEnv({ output, ffmpeg }))).rejects.toThrow('ffmpeg failed')

    expect(output.events).toEqual(['assertWritable', 'claim talk', 'abandon'])
  })

  it('claims nothing when the clip is all silence', async () => {
    const output = fakeOutputFolder()
    const ffmpeg = fakeFfmpeg({ detectSilence: () => [{ start: 0, end: 4 }] })

    await expect(runCut('quiet.mp4', { settings: NORMAL_SETTINGS, outDir: 'out' }, fakeEnv({ output, ffmpeg }))).rejects.toThrow(/only silence/)

    expect(output.events).toEqual(['assertWritable'])
  })

  it('stops before looking at the clip when the output folder is refused', async () => {
    const output = { ...fakeOutputFolder(), assertWritable: () => { throw new UserError('Refusing to write into inbox/', 1) } }
    const ffmpeg = fakeFfmpeg({ probe: () => { throw new Error('should not probe') } })

    await expect(runCut('talk.mp4', { settings: NORMAL_SETTINGS, outDir: 'out' }, fakeEnv({ output, ffmpeg }))).rejects.toThrow(/inbox/)
  })
})

describe('runCut path attacks', () => {
  const tempDir = useTempDirs('cut-attack-')

  it('never writes through a dangling symlink planted at the partial name: the render goes to the next free name and the target stays missing', async () => {
    const dir = tempDir()
    const target = join(dir, 'inbox', 'victim.mp4') // does not exist: the symlink dangles
    mkdirSync(join(dir, 'inbox'))
    mkdirSync(join(dir, 'out'))
    symlinkSync(target, join(dir, 'out', 'talk.cut.partial.mp4'))
    // like ffmpeg: opens the path it is given and writes, following any symlink
    const ffmpeg = fakeFfmpeg({ render: async (_clip, _plan, path) => { writeFileSync(path, 'video') } })

    const result = await runCut('talk.mp4', { settings: NORMAL_SETTINGS, outDir: 'out' }, fakeEnv({ output: realOutputFolder(join(dir, 'out')), ffmpeg }))

    expect(existsSync(target)).toBe(false)
    expect(readdirSync(join(dir, 'inbox'))).toEqual([])
    expect(result.videoPath).toBe(join(dir, 'out', 'talk.cut-2.mp4'))
  })
})

