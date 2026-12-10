import { isAbsolute, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { CutList } from './cut-list.ts'
import { runCut } from './cut-command.ts'
import { UserError } from './user-error.ts'
import { NORMAL_SETTINGS } from './settings.ts'
import { fakeFfmpeg, fakeOutputFolder } from './testing/fakes.ts'

describe('runCut with fakes', () => {
  it('renders the kept parts to the claimed name and saves the cut list', async () => {
    const output = fakeOutputFolder<CutList>()
    const rendered: string[] = []
    const ffmpeg = fakeFfmpeg({ render: async (_clip, _parts, path) => { rendered.push(path) } })

    const result = await runCut({ clip: 'inbox/talk.mp4', output, ffmpeg, settings: NORMAL_SETTINGS })

    expect(result.list.outputSeconds).toBeCloseTo(2.24, 6)
    expect(result.videoPath).toBe('/fake/talk.cut.mp4')
    expect(result.listPath).toBe('/fake/talk.cut.json')
    expect(result.nothingToCut).toBe(false)
    expect(rendered).toEqual(['/fake/talk.cut.mp4'])
    expect(output.events).toEqual(['assertWritable', 'claim talk', 'commit'])
    expect(output.saved[0]?.parts).toEqual([{ start: 0, end: 1.12 }, { start: 2.88, end: 4 }])
  })

  it('saves every setting that made the cuts in the cut list', async () => {
    const output = fakeOutputFolder<CutList>()

    await runCut({ clip: 'inbox/talk.mp4', output, ffmpeg: fakeFfmpeg(), settings: NORMAL_SETTINGS })

    expect(output.saved[0]).toMatchObject({ style: 'normal', noiseDb: -35, minSilence: 0.5, padding: 0.12, joinFadeSeconds: 0.01 })
  })

  it('saves the source as an absolute path, so the cut list still finds it from another folder', async () => {
    const output = fakeOutputFolder<CutList>()

    await runCut({ clip: join('inbox', 'talk.mp4'), output, ffmpeg: fakeFfmpeg(), settings: NORMAL_SETTINGS })

    const source = output.saved[0]?.source ?? ''
    expect(isAbsolute(source)).toBe(true)
    expect(source.endsWith(join('inbox', 'talk.mp4'))).toBe(true)
  })

  it('gives the claimed name back when the render fails', async () => {
    const output = fakeOutputFolder()
    const ffmpeg = fakeFfmpeg({ render: () => { throw new UserError('ffmpeg failed', 2) } })

    await expect(runCut({ clip: 'talk.mp4', output, ffmpeg, settings: NORMAL_SETTINGS })).rejects.toThrow('ffmpeg failed')

    expect(output.events).toEqual(['assertWritable', 'claim talk', 'abandon'])
  })

  it('claims nothing when the clip is all silence', async () => {
    const output = fakeOutputFolder()
    const ffmpeg = fakeFfmpeg({ detectSilence: () => [{ start: 0, end: 4 }] })

    await expect(runCut({ clip: 'quiet.mp4', output, ffmpeg, settings: NORMAL_SETTINGS })).rejects.toThrow(/only silence/)

    expect(output.events).toEqual(['assertWritable'])
  })

  it('stops before looking at the clip when the output folder is refused', async () => {
    const output = { ...fakeOutputFolder(), assertWritable: () => { throw new UserError('Refusing to write into inbox/', 1) } }
    const ffmpeg = fakeFfmpeg({ probe: () => { throw new Error('should not probe') } })

    await expect(runCut({ clip: 'talk.mp4', output, ffmpeg, settings: NORMAL_SETTINGS })).rejects.toThrow(/inbox/)
  })
})
