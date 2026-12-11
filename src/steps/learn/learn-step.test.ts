import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { realOutputFolder } from '../../adapters/output-folder.ts'
import type { Ffmpeg } from '../../adapters/ffmpeg.ts'
import type { Transcriber } from '../../adapters/whisper.ts'
import { parseStyle } from '../../domain/style.ts'
import { SetupError, UserError } from '../../domain/user-error.ts'
import { fakeFfmpeg, fakeTranscriber, memoryMeasureCache } from '../../testing/fakes.ts'
import { sceneFrame } from '../../testing/punch-frames.ts'
import { captionFrame } from '../../testing/caption-frames.ts'
import { useTempDirs } from '../../testing/run-cli.ts'
import { spoken } from '../../testing/words.ts'
import type { StepEnv } from '../step.ts'
import { parseStepArgs } from '../step.ts'
import { learnStep } from './learn-step.ts'

const FPS = 25

/**
 * A fake ffmpeg for a 30 s reference video edited at calm: cuts at 5.2, 10.1 and 20.04 s, each in a kept pause (0.4, 0.4, 0.12 s)
 * and each a 6% punch-in (the frame just before a cut is the scene, the one at it is 6% closer); -14 LUFS.
 */
function calmReference(overrides: Partial<Ffmpeg> = {}): Ffmpeg {
  const cuts = [5.2, 10.1, 20.04]
  return fakeFfmpeg({
    probe: () => ({ seconds: 30, fps: FPS }),
    shotChanges: () => cuts,
    detectSilence: () => [{ start: 0, end: 0.2 }, { start: 5, end: 5.4 }, { start: 10, end: 10.4 }, { start: 15, end: 16 }, { start: 20, end: 20.12 }, { start: 29.8, end: 30 }],
    greyFrame: (_clip, seconds) => (cuts.some((cut) => seconds > cut - 1 / FPS && seconds <= cut) ? sceneFrame(1.06) : sceneFrame()),
    loudness: () => -14,
    ...overrides,
  })
}

describe('learnStep.run', () => {
  const tempDir = useTempDirs('learn-step-')

  /** A folder holding one reference video (its bytes are never read: the fake ffmpeg answers), and the env that measures it. */
  function setup(ffmpeg = calmReference()): { readonly folder: string; readonly env: StepEnv } {
    const folder = tempDir()
    writeFileSync(join(folder, 'ref.mp4'), 'x')
    return { folder, env: { ffmpeg, outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber(spoken(Array.from({ length: 30 }, () => 'word'))) } }
  }

  it('writes a preset the editor reads and a report beside it, learned from the videos', async () => {
    const { folder, env } = setup()

    const result = await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env)

    expect(result.presetPath).toBe(join(folder, 'mine.style.json'))
    expect(result.reportPath).toBe(join(folder, 'mine.style.md'))
    const style = parseStyle(readFileSync(result.presetPath, 'utf8'), result.presetPath)
    expect({ id: style.id, cut: style.cut, zoom: style.zoom }).toEqual({ id: 'mine', cut: { noiseDb: -35, minSilence: 0.75, padding: 0.2 }, zoom: { strength: 1.06 } })
    expect(readFileSync(result.reportPath, 'utf8')).toContain('- Pauses kept at cuts: about 0.4 s, so padding 0.2 s; pauses from 0.75 s are cut.')
  })
})

/**
 * A fake ffmpeg for a 30 s reference edited with a small punch-in: the same cuts and pauses as calmReference, each a `strength` punch-in,
 * which scdet scores `score` (0 to 100) from one frame to the next: a cut is only found when asked for changes at or under that score.
 */
function smallZoomReference(strength: number, score: number, overrides: Partial<Ffmpeg> = {}): Ffmpeg {
  const cuts = [5.2, 10.1, 20.04]
  return calmReference({
    shotChanges: (_clip, threshold) => (threshold <= score ? cuts : []),
    greyFrame: (_clip, seconds) => (cuts.some((cut) => seconds > cut - 1 / FPS && seconds <= cut) ? sceneFrame(strength) : sceneFrame()),
    ...overrides,
  })
}

describe('learnStep.run finds cuts that only a small punch-in shows', () => {
  const tempDir = useTempDirs('learn-small-')

  it('learns a 3% punch-in that scdet scores well under a hard cut', async () => {
    const folder = tempDir()
    writeFileSync(join(folder, 'ref.mp4'), 'x')
    const env: StepEnv = { ffmpeg: smallZoomReference(1.03, 1), outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber([]) }

    const { preset } = await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env)

    expect({ cut: preset.cut, zoom: preset.zoom }).toEqual({ cut: { minSilence: 0.75, padding: 0.2 }, zoom: { strength: 1.03 } })
  })
})

describe('learnStep.run with videos it cannot use', () => {
  const tempDir = useTempDirs('learn-skip-')

  it('skips a broken link in the folder and names it in the report', async () => {
    const folder = tempDir()
    writeFileSync(join(folder, 'ref.mp4'), 'x')
    symlinkSync(join(folder, 'moved-away.mp4'), join(folder, 'gone.mp4'))
    const env: StepEnv = { ffmpeg: calmReference(), outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber([]) }

    const result = await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env)

    expect(readFileSync(result.reportPath, 'utf8')).toContain('Skipped: gone.mp4 (a link to a file that is not there).')
  })

  it('skips a video ffprobe cannot read, names it plainly, and still learns from the rest', async () => {
    const folder = tempDir()
    writeFileSync(join(folder, 'a-broken.mp4'), 'x')
    writeFileSync(join(folder, 'ref.mp4'), 'x')
    const real = calmReference()
    const ffmpeg = calmReference({
      probe: (clip) => {
        if (clip.endsWith('a-broken.mp4')) throw new UserError('ffprobe failed (exit 1):\na-broken.mp4: Invalid data found when processing input', 2)
        return real.probe(clip)
      },
    })
    const env: StepEnv = { ffmpeg, outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber([]) }

    const result = await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env)

    expect({ videoCount: result.videoCount, zoom: result.preset.zoom }).toEqual({ videoCount: 1, zoom: { strength: 1.06 } })
    const report = readFileSync(result.reportPath, 'utf8')
    expect(report).toContain('Skipped: a-broken.mp4 (not a video I can read: it may be broken or still downloading).')
    expect(report).not.toContain('ffprobe')
  })

  it('says plainly (exit 1) when no video can be read, and writes nothing', async () => {
    const folder = tempDir()
    writeFileSync(join(folder, 'a.mp4'), 'x')
    writeFileSync(join(folder, 'b.mp4'), 'x')
    const ffmpeg = calmReference({ probe: () => { throw new UserError('ffprobe failed (exit 1):\nInvalid data found when processing input', 2) } })
    const env: StepEnv = { ffmpeg, outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber([]) }

    const failure = await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env).then(() => undefined, (error: unknown) => error)

    expect(failure instanceof UserError ? [failure.exitCode, failure.message] : failure).toEqual([1, `None of the 2 videos in ${folder} could be read (a.mp4, b.mp4): they may be broken or still downloading, so nothing was learned.`])
    expect(readdirSync(folder).sort()).toEqual(['a.mp4', 'b.mp4'])
  })
})

describe('learnStep.run never writes where it must not', () => {
  const tempDir = useTempDirs('learn-attack-')

  /** A reference folder (named inbox: reading it is fine) with one video, a measuring env, and a protected inbox elsewhere with a link to it. */
  function setup(): { readonly root: string; readonly folder: string; readonly env: StepEnv } {
    const root = tempDir()
    const folder = join(root, 'refs', 'inbox')
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'ref.mp4'), 'x')
    mkdirSync(join(root, 'inbox'))
    symlinkSync(join(root, 'inbox'), join(root, 'to-inbox'))
    return { root, folder, env: { ffmpeg: calmReference(), outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber([]) } }
  }

  it.each([
    ['the reference folder itself, when it is an inbox', (): string[] => []],
    ['a link to an inbox', (root: string): string[] => ['--out', join(root, 'to-inbox')]],
    ['an inbox in other letter case', (root: string): string[] => ['--out', join(root, 'INBOX')]],
    ['an inbox reached through ..', (root: string): string[] => ['--out', join(root, 'refs', '..', 'inbox', 'styles')]],
  ])('refuses to write into %s, and writes nothing anywhere', async (_what, out) => {
    const { root, folder, env } = setup()
    const before = listTree(root)

    await expect(learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine', ...out(root)]), env)).rejects.toThrow('Refusing to write into inbox/')
    expect(listTree(root)).toEqual(before)
  })

  it('gives two runs at once two names, and overwrites neither', async () => {
    const { root, folder, env } = setup()
    const out = join(root, 'styles')

    const results = await Promise.all([1, 2].map(() => learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine', '--out', out]), env)))

    expect(results.map((result) => result.presetPath).sort()).toEqual([join(out, 'mine.style-2.json'), join(out, 'mine.style.json')])
    expect(readdirSync(out).sort()).toEqual(['mine.style-2.json', 'mine.style-2.md', 'mine.style.json', 'mine.style.md'])
  })
})

/** Every path under `dir`, so a test can see that nothing was added. */
const listTree = (dir: string): string[] => readdirSync(dir, { recursive: true }).map(String).sort()

describe('learnStep.parse', () => {
  const tempDir = useTempDirs('learn-parse-')

  it('names the style after the folder and writes beside the videos unless told', () => {
    const folder = join(tempDir(), 'Ali Like')
    mkdirSync(folder)
    writeFileSync(join(folder, 'one.mp4'), 'x')

    expect(parseStepArgs(learnStep, [folder])).toEqual({ folder, videos: [join(folder, 'one.mp4')], name: 'ali-like', outDir: folder })
    expect(parseStepArgs(learnStep, [folder, '--name', 'warm', '--out', 'styles']).name).toBe('warm')
    expect(parseStepArgs(learnStep, [folder, '--name', 'warm', '--out', 'styles']).outDir).toBe('styles')
  })

  it.each([
    ['a built-in name', ['--name', 'punchy'], '"punchy" cannot name a style'],
    ['a name with spaces', ['--name', 'Ali Like'], '"Ali Like" cannot name a style'],
    ['an empty --out', ['--name', 'mine', '--out', ''], '--out needs a folder'],
  ])('refuses %s (exit 1) before anything runs', (_what, flags, message) => {
    const folder = tempDir()
    writeFileSync(join(folder, 'one.mp4'), 'x')

    expect(() => parseStepArgs(learnStep, [folder, ...flags])).toThrow(message)
  })


  it('asks for --name when the folder name cannot be one', () => {
    const folder = join(tempDir(), 'calm')
    mkdirSync(folder)
    writeFileSync(join(folder, 'one.mp4'), 'x')

    expect(() => parseStepArgs(learnStep, [folder])).toThrow('"calm" cannot name a style: use --name')
  })
})

describe('learnStep.format', () => {
  it('names both files and says how to use the preset', () => {
    const line = learnStep.format({ presetPath: 'styles/mine.style.json', reportPath: 'styles/mine.style.md', preset: { id: 'mine', version: 1, extends: 'calm' }, videoCount: 3 })

    expect(line).toBe('Learned "mine" from 3 videos: styles/mine.style.json (report: styles/mine.style.md). Use it with: edit <clip> --style styles/mine.style.json')
  })
})

describe('learnStep.run learns the caption look', () => {
  const tempDir = useTempDirs('learn-captions-')

  it('samples the frames of every stretch and puts the captions it sees in the preset', async () => {
    const folder = tempDir()
    writeFileSync(join(folder, 'ref.mp4'), 'x')
    const asked: number[] = []
    const ffmpeg = calmReference({
      colourFrames: (_clip, { from }, size) => {
        asked.push(from)
        // two frames a stretch (not seconds * fps): each one is read in full, and that is slow
        return Array.from({ length: 2 }, (_, i) => captionFrame({ ...size, centreY: 0.7, capPx: 25, words: 2 + (i % 2) }))
      },
    })
    const env: StepEnv = { ffmpeg, outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber([]) }

    const { preset } = await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env)

    expect(asked).toEqual([0, 10, 20])
    expect(preset.caption).toEqual({ colours: { pill: '#F7F0E1', ink: '#1B1F2E', active: '#1B1F2E' }, landscape: { sizePx: 71, centerY: 0.7, limits: { maxWords: 3 } } })
  })
})

describe('learnStep.run on pictures of odd shapes', () => {
  const tempDir = useTempDirs('learn-shapes-')

  it('reads the frames of a very wide video no more than 1920 pixels wide', async () => {
    const folder = tempDir()
    writeFileSync(join(folder, 'ref.mp4'), 'x')
    const widths: number[] = []
    const ffmpeg = calmReference({
      videoSize: () => ({ width: 3840, height: 960 }),
      colourFrames: (_clip, _span, size) => { widths.push(size.width); return [] },
    })
    const env: StepEnv = { ffmpeg, outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber([]) }

    await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env)

    expect(Math.max(...widths)).toBeLessThanOrEqual(1920)
  })

  it('skips a picture far wider than any video (4000 x 16), saying why, without reading a frame of it', async () => {
    const folder = tempDir()
    writeFileSync(join(folder, 'a-strip.mp4'), 'x')
    writeFileSync(join(folder, 'ref.mp4'), 'x')
    const framesRead: string[] = []
    const real = calmReference()
    const ffmpeg = calmReference({
      videoSize: (clip) => (clip.endsWith('a-strip.mp4') ? { width: 4000, height: 16 } : real.videoSize(clip)),
      colourFrames: (clip) => { framesRead.push(clip); return [] },
      greyFrame: (clip, seconds, size) => { framesRead.push(clip); return real.greyFrame(clip, seconds, size) },
    })
    const env: StepEnv = { ffmpeg, outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber([]) }

    const result = await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env)

    expect(framesRead.filter((clip) => clip.endsWith('a-strip.mp4'))).toEqual([])
    expect(readFileSync(result.reportPath, 'utf8')).toContain('Skipped: a-strip.mp4 (its picture is 4000 x 16, too wide or too tall for a video to learn from).')
  })
})

describe('learnStep.run when the machine, not a video, is the problem', () => {
  const tempDir = useTempDirs('learn-machine-')

  it('stops with the tool\'s own plain sentence when ffmpeg is missing, instead of calling every video broken', async () => {
    const folder = tempDir()
    writeFileSync(join(folder, 'a.mp4'), 'x')
    writeFileSync(join(folder, 'b.mp4'), 'x')
    const missing = new SetupError('ffprobe is not installed or not on PATH. Install ffmpeg and try again.')
    const env: StepEnv = { ffmpeg: calmReference({ probe: () => { throw missing } }), outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber([]) }

    await expect(learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env)).rejects.toBe(missing)
    expect(readdirSync(folder).sort()).toEqual(['a.mp4', 'b.mp4'])
  })

  it('stops with a plain sentence when the disk is full (ENOSPC), instead of skipping the video', async () => {
    const folder = tempDir()
    writeFileSync(join(folder, 'a.mp4'), 'x')
    const full = Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' })
    const env: StepEnv = { ffmpeg: calmReference({ extractAudio: async () => { throw full } }), outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber([]) }

    await expect(learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env)).rejects.toMatchObject({ exitCode: 2, message: 'The disk is full (no space left on device). Free some space and run it again.' })
  })

  it('checks the transcriber once, before measuring any video, so a missing Whisper is told at once and not after hours', async () => {
    const folder = tempDir()
    writeFileSync(join(folder, 'a.mp4'), 'x')
    writeFileSync(join(folder, 'b.mp4'), 'x')
    const events: string[] = []
    const real = calmReference()
    const ffmpeg = calmReference({ probe: (clip) => { events.push(`probe ${basename(clip)}`); return real.probe(clip) } })
    const transcriber: Transcriber = { transcribe: async () => [], check: async () => { events.push('check') } }
    const env: StepEnv = { ffmpeg, outputFolder: (dir) => realOutputFolder(dir), transcriber }

    await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env)

    expect(events.filter((event) => event === 'check' || event.startsWith('probe')).slice(0, 2)).toEqual(['check', 'probe a.mp4'])
    expect(events.filter((event) => event === 'check')).toHaveLength(1)
  })
})


describe('learnStep.run on many long videos', () => {
  const tempDir = useTempDirs('learn-long-')

  it('deletes each video\'s sound file once it is heard, so the work folder never holds them all', async () => {
    const folder = tempDir()
    for (const name of ['a.mp4', 'b.mp4']) writeFileSync(join(folder, name), 'x')
    const heard: string[] = []
    const stillThere: string[][] = []
    // no cuts: reading the frames at each is slow, and not what this is about
    const ffmpeg = calmReference({ shotChanges: () => [], extractAudio: async (_clip, wav) => { writeFileSync(wav, 'sound') } })
    const transcriber: Transcriber = {
      transcribe: async (wav) => { stillThere.push(heard.filter((earlier) => existsSync(earlier))); heard.push(wav); return [] },
    }
    const env: StepEnv = { ffmpeg, outputFolder: (dir) => realOutputFolder(dir), transcriber }

    await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env)

    expect(stillThere).toEqual([[], []])
  })
})

describe('learnStep.run again on the same videos', () => {
  const tempDir = useTempDirs('learn-again-')

  it('takes each video measured before from the cache, so a stopped run picks up where it was', async () => {
    const folder = tempDir()
    writeFileSync(join(folder, 'a.mp4'), 'x')
    const measured: string[] = []
    const ffmpeg = calmReference({ shotChanges: (clip) => { measured.push(basename(clip)); return [5.2, 10.1, 20.04] } })
    const env: StepEnv = { ffmpeg, outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber([]), measureCache: memoryMeasureCache() }

    const first = await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine', '--out', join(folder, 'one')]), env)
    const second = await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine', '--out', join(folder, 'two')]), env)

    expect(measured).toEqual(['a.mp4'])
    expect(second.preset).toEqual(first.preset)
  })
})

describe('learnStep.run says how long it will take', () => {
  const tempDir = useTempDirs('learn-estimate-')

  it('tells a rough time from how much video there is to measure, before it starts', async () => {
    const folder = tempDir()
    writeFileSync(join(folder, 'a.mp4'), 'x')
    writeFileSync(join(folder, 'b.mp4'), 'x')
    const lines: string[] = []
    // two half-hour videos (the cuts are the calm reference's: only the length matters here)
    const ffmpeg = calmReference({ probe: () => ({ seconds: 1800, fps: 25 }), shotChanges: () => [] })
    const env: StepEnv = { ffmpeg, outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber([]), log: (line) => { lines.push(line) } }

    await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env)

    expect(lines[0]).toBe('2 videos, 60 min of video to measure: this takes roughly 15 to 60 min.')
  })

  it('tells a video under a minute long in seconds, not rounded up to a minute', async () => {
    const folder = tempDir()
    writeFileSync(join(folder, 'a.mp4'), 'x')
    const lines: string[] = []
    const ffmpeg = calmReference({ probe: () => ({ seconds: 24, fps: 25 }), shotChanges: () => [] })
    const env: StepEnv = { ffmpeg, outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber([]), log: (line) => { lines.push(line) } }

    await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env)

    expect(lines[0]).toBe('1 video, 24 s of video to measure: this takes under a minute.')
  })
})

describe('learnStep picture look', () => {
  const tempDir = useTempDirs('learn-look-')

  it('measures each video\'s picture look and records it in the report', async () => {
    const folder = tempDir()
    writeFileSync(join(folder, 'ref.mp4'), 'x')
    const ffmpeg = calmReference({ pictureLook: () => ({ brightness: 0.42, contrast: 0.66, saturation: 0.31, warmth: -9 }) })
    const env: StepEnv = { ffmpeg, outputFolder: (dir) => realOutputFolder(dir), transcriber: fakeTranscriber([]) }

    const result = await learnStep.run(parseStepArgs(learnStep, [folder, '--name', 'mine']), env)

    expect(readFileSync(result.reportPath, 'utf8')).toContain('- Picture look: brightness 42%, contrast 66%, saturation 31%, warmth -9 (cool).')
  })
})
