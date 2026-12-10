import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { CutList } from '../../domain/cut-list.ts'
import type { ZoomPlan } from '../../domain/zoom-plan.ts'
import { UserError } from '../../domain/user-error.ts'
import { fakeFfmpeg, fakeOutputFolder } from '../../testing/fakes.ts'
import { useTempDirs } from '../../testing/run-cli.ts'
import { runZoom, type ZoomFile } from './zoom-command.ts'

/** A saved cut list of 4 s + 3 s parts from a 20 s clip, style normal. */
const CUT_LIST: CutList = {
  source: '/inbox/talk.mov', style: 'normal', noiseDb: -35, sourceSeconds: 20, outputSeconds: 7,
  parts: [{ start: 1, end: 5 }, { start: 9, end: 12 }],
}
const FOCUS = { x: 0.5, y: 0.4 }

describe('runZoom with fakes', () => {
  const tempDir = useTempDirs('zoom-command-')

  it('plans from the cut list saved next to the video, renders to the claimed name and saves the plan', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.cut.json'), JSON.stringify(CUT_LIST))
    const output = fakeOutputFolder<ZoomFile>()
    const rendered: { path: string; plan: ZoomPlan }[] = []
    const ffmpeg = fakeFfmpeg({
      probe: () => ({ seconds: 7, fps: 25 }),
      zoom: async (_clip, plan, path) => { rendered.push({ path, plan }) },
    })

    const result = await runZoom({ video: join(dir, 'talk.cut.mp4'), focus: FOCUS, output, ffmpeg })

    const plan: ZoomPlan = {
      strength: 1.12, focus: FOCUS,
      segments: [{ start: 0, end: 4, from: 1, to: 1 }, { start: 4, end: 7, from: 1.12, to: 1.12 }],
    }
    expect(result).toEqual({ plan, videoPath: '/fake/talk.cut.zoom.mp4', planPath: '/fake/talk.cut.zoom.json' })
    expect(rendered).toEqual([{ path: '/fake/talk.cut.zoom.mp4', plan }])
    expect(output.events).toEqual(['assertWritable', 'claim talk.cut', 'commit'])
    expect(output.saved).toEqual([{ source: join(dir, 'talk.cut.mp4'), cutList: join(dir, 'talk.cut.json'), ...plan }])
  })

  it('refuses a video whose length does not match the cut list, before claiming anything', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.cut.json'), JSON.stringify(CUT_LIST))
    const output = fakeOutputFolder<ZoomFile>()
    const ffmpeg = fakeFfmpeg({ probe: () => ({ seconds: 9.5, fps: 25 }) })

    const failure = runZoom({ video: join(dir, 'talk.cut.mp4'), focus: FOCUS, output, ffmpeg })

    await expect(failure).rejects.toThrow(UserError)
    await expect(failure).rejects.toThrow(/9\.5 s.*7 s/)
    expect(output.events).toEqual(['assertWritable'])
  })

  it('refuses a cut list file that is not a cut list, in plain words, naming the file', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.cut.json'), '{"words": []}')

    const failure = runZoom({ video: join(dir, 'talk.cut.mp4'), focus: FOCUS, output: fakeOutputFolder(), ffmpeg: fakeFfmpeg() })

    await expect(failure).rejects.toThrow(UserError)
    await expect(failure).rejects.toThrow(/talk\.cut\.json is not a cut list: Cut list has no source/)
  })

  it('gives the claimed name back when the render fails', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.cut.json'), JSON.stringify(CUT_LIST))
    const output = fakeOutputFolder<ZoomFile>()
    const ffmpeg = fakeFfmpeg({ probe: () => ({ seconds: 7, fps: 25 }), zoom: () => { throw new UserError('ffmpeg failed', 2) } })

    await expect(runZoom({ video: join(dir, 'talk.cut.mp4'), focus: FOCUS, output, ffmpeg })).rejects.toThrow('ffmpeg failed')

    expect(output.events).toEqual(['assertWritable', 'claim talk.cut', 'abandon'])
  })

  it('stops before reading the cut list when the output folder is refused', async () => {
    const output = { ...fakeOutputFolder(), assertWritable: () => { throw new UserError('Refusing to write into inbox/', 1) } }

    await expect(runZoom({ video: join(tempDir(), 'talk.cut.mp4'), focus: FOCUS, output, ffmpeg: fakeFfmpeg() })).rejects.toThrow(/inbox/)
  })

  it('zooms by the strength of the cut list\'s style when no strength is given', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.cut.json'), JSON.stringify({ ...CUT_LIST, style: 'punchy' }))
    const ffmpeg = fakeFfmpeg({ probe: () => ({ seconds: 7, fps: 25 }) })

    const { plan } = await runZoom({ video: join(dir, 'talk.cut.mp4'), focus: FOCUS, output: fakeOutputFolder(), ffmpeg })

    expect(plan.strength).toBe(1.18)
    expect(plan.segments[1]?.to).toBe(1.18)
  })

  it('zooms by the strength it is given, whatever the style, and reads the cut list it is pointed at', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'mine.json'), JSON.stringify({ ...CUT_LIST, style: 'calm' }))
    const ffmpeg = fakeFfmpeg({ probe: () => ({ seconds: 7, fps: 25 }) })

    const { plan } = await runZoom({ video: join(dir, 'talk.cut.mp4'), cutList: join(dir, 'mine.json'), strength: 1.3, focus: FOCUS, output: fakeOutputFolder(), ffmpeg })

    expect(plan.strength).toBe(1.3)
    expect(plan.segments).toHaveLength(2)
  })
})
