import { existsSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { CutList } from '../../domain/cut-list.ts'
import type { ZoomPlan } from '../../domain/zoom-plan.ts'
import { realOutputFolder } from '../../adapters/output-folder.ts'
import { UserError } from '../../domain/user-error.ts'
import { fakeFfmpeg, fakeOutputFolder, fakeEnv } from '../../testing/fakes.ts'
import { useTempDirs } from '../../testing/run-cli.ts'
import { runZoom, type ZoomFile } from './zoom-command.ts'
import { zoomFilter } from '../../render/zoom-filter.ts'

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
    const passes: { path: string; filters: readonly string[] }[] = []
    const ffmpeg = fakeFfmpeg({
      probe: () => ({ seconds: 7, fps: 25 }),
      reencode: async (_clip, filters, path) => { passes.push({ path, filters }) },
    })

    const result = await runZoom(join(dir, 'talk.cut.mp4'), { focus: FOCUS, outDir: 'out' }, fakeEnv({ output, ffmpeg }))

    const plan: ZoomPlan = {
      strength: 1.12, focus: FOCUS,
      stretches: [{ start: 0, end: 4, from: 1, to: 1 }, { start: 4, end: 7, from: 1.12, to: 1.12 }],
    }
    // a pass rendered `plan` when its filters are exactly the zoom filter of `plan` at the video's 25 fps
    const rendered = passes.map(({ path, filters }) => ({ path, plan: filters.join(',') === zoomFilter(plan, 25) ? plan : filters }))
    expect(result).toEqual({ plan, videoPath: '/fake/talk.cut.zoom.mp4', planPath: '/fake/talk.cut.zoom.json' })
    expect(rendered).toEqual([{ path: '/fake/talk.cut.zoom.mp4', plan }])
    expect(output.events).toEqual(['assertWritable', 'claim talk.cut', 'commit'])
    expect(output.saved).toEqual([{ source: join(dir, 'talk.cut.mp4'), cutList: join(dir, 'talk.cut.json'), fps: 25, ...plan }])
  })

  it('finds <name>.cut.json next to a video the owner renamed (my-edit.mp4 -> my-edit.cut.json)', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'my-edit.cut.json'), JSON.stringify(CUT_LIST))
    const output = fakeOutputFolder<ZoomFile>()
    const ffmpeg = fakeFfmpeg({ probe: () => ({ seconds: 7, fps: 25 }) })

    await runZoom(join(dir, 'my-edit.mp4'), { focus: FOCUS, outDir: 'out' }, fakeEnv({ output, ffmpeg }))

    expect(output.saved.map((file) => file.cutList)).toEqual([join(dir, 'my-edit.cut.json')])
  })

  it('refuses a video whose length does not match the cut list, before claiming anything', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.cut.json'), JSON.stringify(CUT_LIST))
    const output = fakeOutputFolder<ZoomFile>()
    const ffmpeg = fakeFfmpeg({ probe: () => ({ seconds: 9.5, fps: 25 }) })

    const failure = runZoom(join(dir, 'talk.cut.mp4'), { focus: FOCUS, outDir: 'out' }, fakeEnv({ output, ffmpeg }))

    await expect(failure).rejects.toThrow(UserError)
    await expect(failure).rejects.toThrow(/9\.5 s.*7 s/)
    expect(output.events).toEqual(['assertWritable'])
  })

  it('refuses a cut list with its last part dropped, even when its stored total still matches the video', async () => {
    const dir = tempDir()
    // the stored outputSeconds says 7, the video is 7 s, but the parts only add up to 4 s
    writeFileSync(join(dir, 'talk.cut.json'), JSON.stringify({ ...CUT_LIST, parts: [{ start: 1, end: 5 }] }))
    const output = fakeOutputFolder<ZoomFile>()
    const ffmpeg = fakeFfmpeg({ probe: () => ({ seconds: 7, fps: 25 }) })

    const failure = runZoom(join(dir, 'talk.cut.mp4'), { focus: FOCUS, outDir: 'out' }, fakeEnv({ output, ffmpeg }))

    await expect(failure).rejects.toThrow(UserError)
    await expect(failure).rejects.toThrow("This cut list doesn't match the video")
    expect(output.events).toEqual(['assertWritable'])
  })

  it('accepts a video one frame off the parts (25 fps: 7.04 s) and refuses two frames off (7.08 s)', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.cut.json'), JSON.stringify(CUT_LIST))
    const run = (seconds: number) => runZoom(join(dir, 'talk.cut.mp4'), { focus: FOCUS, outDir: 'out' }, fakeEnv({ output: fakeOutputFolder<ZoomFile>(), ffmpeg: fakeFfmpeg({ probe: () => ({ seconds, fps: 25 }) }) }))

    await expect(run(7.04)).resolves.toBeDefined()
    await expect(run(7.08)).rejects.toThrow("This cut list doesn't match the video")
  })

  it('refuses a cut list file that is not a cut list, in plain words, naming the file', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.cut.json'), '{"words": []}')

    const failure = runZoom(join(dir, 'talk.cut.mp4'), { focus: FOCUS, outDir: 'out' }, fakeEnv({ output: fakeOutputFolder(), ffmpeg: fakeFfmpeg() }))

    await expect(failure).rejects.toThrow(UserError)
    await expect(failure).rejects.toThrow(/talk\.cut\.json is not a cut list: Cut list has no source/)
  })

  it('gives the claimed name back when the render fails', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.cut.json'), JSON.stringify(CUT_LIST))
    const output = fakeOutputFolder<ZoomFile>()
    const ffmpeg = fakeFfmpeg({ probe: () => ({ seconds: 7, fps: 25 }), reencode: () => { throw new UserError('ffmpeg failed', 2) } })

    await expect(runZoom(join(dir, 'talk.cut.mp4'), { focus: FOCUS, outDir: 'out' }, fakeEnv({ output, ffmpeg }))).rejects.toThrow('ffmpeg failed')

    expect(output.events).toEqual(['assertWritable', 'claim talk.cut', 'abandon'])
  })

  it('stops before reading the cut list when the output folder is refused', async () => {
    const output = { ...fakeOutputFolder(), assertWritable: () => { throw new UserError('Refusing to write into inbox/', 1) } }

    await expect(runZoom(join(tempDir(), 'talk.cut.mp4'), { focus: FOCUS, outDir: 'out' }, fakeEnv({ output, ffmpeg: fakeFfmpeg() }))).rejects.toThrow(/inbox/)
  })

  it('zooms by the strength of the cut list\'s style when no strength is given', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.cut.json'), JSON.stringify({ ...CUT_LIST, style: 'punchy' }))
    const ffmpeg = fakeFfmpeg({ probe: () => ({ seconds: 7, fps: 25 }) })

    const { plan } = await runZoom(join(dir, 'talk.cut.mp4'), { focus: FOCUS, outDir: 'out' }, fakeEnv({ output: fakeOutputFolder(), ffmpeg }))

    expect(plan.strength).toBe(1.18)
    expect(plan.stretches[1]?.to).toBe(1.18)
  })

  it('zooms by the strength saved in the cut list, so a preset\'s cut list zooms by the preset\'s strength', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.cut.json'), JSON.stringify({ ...CUT_LIST, style: 'warm', zoomStrength: 1.1 }))
    const ffmpeg = fakeFfmpeg({ probe: () => ({ seconds: 7, fps: 25 }) })

    const { plan } = await runZoom(join(dir, 'talk.cut.mp4'), { focus: FOCUS, outDir: 'out' }, fakeEnv({ output: fakeOutputFolder(), ffmpeg }))

    expect(plan.stretches[1]?.to).toBe(1.1)
  })

  it('zooms by the strength it is given, whatever the style, and reads the cut list it is pointed at', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'mine.json'), JSON.stringify({ ...CUT_LIST, style: 'calm' }))
    const ffmpeg = fakeFfmpeg({ probe: () => ({ seconds: 7, fps: 25 }) })

    const { plan } = await runZoom(join(dir, 'talk.cut.mp4'), { cutList: join(dir, 'mine.json'), strength: 1.3, focus: FOCUS, outDir: 'out' }, fakeEnv({ output: fakeOutputFolder(), ffmpeg }))

    expect(plan.strength).toBe(1.3)
    expect(plan.stretches).toHaveLength(2)
  })
})

describe('runZoom path attacks', () => {
  const tempDir = useTempDirs('zoom-attack-')

  /** A folder with a cut video's list in it and an `inbox/` next to an `out/`. */
  const setup = (): string => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.cut.json'), JSON.stringify(CUT_LIST))
    mkdirSync(join(dir, 'inbox'))
    mkdirSync(join(dir, 'out'))
    return dir
  }
  const ffmpeg = fakeFfmpeg({
    probe: () => ({ seconds: 7, fps: 25 }),
    // like ffmpeg: opens the path it is given and writes, following any symlink
    reencode: async (_clip, _filters, path) => { writeFileSync(path, 'video') },
  })

  it('never writes through a dangling symlink planted at the partial name: the render goes to the next free name and the target stays missing', async () => {
    const dir = setup()
    const target = join(dir, 'inbox', 'victim.mp4') // does not exist: the symlink dangles
    symlinkSync(target, join(dir, 'out', 'talk.cut.zoom.partial.mp4'))

    const result = await runZoom(join(dir, 'talk.cut.mp4'), { focus: FOCUS, outDir: 'out' }, fakeEnv({ output: realOutputFolder(join(dir, 'out')), ffmpeg }))

    expect(existsSync(target)).toBe(false)
    expect(readdirSync(join(dir, 'inbox'))).toEqual([])
    expect(result.videoPath).toBe(join(dir, 'out', 'talk.cut.zoom-2.mp4'))
  })

  it.each([
    ['a symlink that leads into inbox/', (dir: string) => { symlinkSync(join(dir, 'inbox'), join(dir, 'link')); return join(dir, 'link') }],
    ['an upper-case INBOX folder (Windows names)', (dir: string) => join(dir, 'INBOX')],
    ['a .. that climbs back into inbox/', (dir: string) => join(dir, 'out', '..', 'inbox')],
  ])('refuses to write into %s and writes nothing', async (_what, outFolder) => {
    const dir = setup()

    await expect(runZoom(join(dir, 'talk.cut.mp4'), { focus: FOCUS, outDir: 'out' }, fakeEnv({ output: realOutputFolder(outFolder(dir)), ffmpeg }))).rejects.toThrow(/inbox/)

    expect(readdirSync(join(dir, 'inbox'))).toEqual([])
    expect(existsSync(join(dir, 'INBOX'))).toBe(false)
  })
})
