import { mkdirSync, readFileSync, symlinkSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SetupError, UserError } from '../../domain/user-error.ts'
import type { Transcriber } from '../../adapters/whisper.ts'
import { realOutputFolder } from '../../adapters/output-folder.ts'
import { fakeCutoutMaker, fakeFaceFinder, fakeFfmpeg, fakeTranscriber, isZoomPass, oneFaceFrames, subtitlesIn } from '../../testing/fakes.ts'
import { parseCutList } from '../../domain/cut-list.ts'
import { DEFAULT_FOCUS, planZoom } from '../../domain/zoom-plan.ts'
import { zoomFilter } from '../../render/zoom-filter.ts'
import { useTempDirs } from '../../testing/run-cli.ts'
import { spoken } from '../../testing/words.ts'
import { parseArgs } from '../../parse-args.ts'
import { STEPS } from '../index.ts'
import { command, type StepEnv } from '../step.ts'
import { editStep } from './edit-step.ts'
import { SAMPLE_STYLE_PATH } from '../../testing/sample-style.ts'

/** An ffmpeg whose three video passes each write a small file saying which pass made it. */
const writingFfmpeg = () => fakeFfmpeg({
  detectSilence: () => [],
  render: async (_clip, _plan, output) => { writeFileSync(output, 'cut video') },
  reencode: async (_clip, filters, output) => { writeFileSync(output, isZoomPass(filters) ? 'zoomed video' : 'captioned video') },
})

describe('edit', () => {
  const tempDir = useTempDirs('edit-step-')

  /** Runs `edit` on a pretend raw clip in a temp folder, collecting what it printed. */
  async function runEdit(extra: readonly string[] = [], env: Partial<StepEnv> = {}): Promise<{ dir: string; lines: string[]; final: string }> {
    const dir = tempDir()
    const lines: string[] = []
    const prepared = command(editStep).prepare([join(dir, 'talk.mov'), '--out', join(dir, 'out'), ...extra])
    const final = await prepared.run({
      ffmpeg: writingFfmpeg(), outputFolder: realOutputFolder, transcriber: fakeTranscriber(spoken(['hello', 'there'])),
      log: (line) => lines.push(line), ...env,
    })
    return { dir, lines, final }
  }

  it('runs cut, then zoom, then caption, telling each step as it starts and what it made, then names the finished file', async () => {
    const { dir, lines, final } = await runEdit()

    expect(lines).toHaveLength(6)
    expect(lines.slice(0, 2)).toEqual(['Step 1 of 3: cut', 'Cut: 4.00 s -> 4.00 s (0% removed), style normal, noise floor -35 dB - nothing to cut, re-encoded copy written'])
    expect(lines[2]).toBe('Step 2 of 3: zoom')
    expect(lines[3]).toMatch(/^Zoomed in on 0 stretches: .*talk\.cut\.zoom\.mp4/)
    expect(lines[4]).toBe('Step 3 of 3: caption')
    expect(lines[5]).toMatch(/^Captioned 2 words in 1 lines: .*talk\.cut\.zoom\.captioned\.mp4/)
    expect(final).toBe(`Finished: ${join(dir, 'out', 'talk.edited.mp4')}`)
    expect(readFileSync(join(dir, 'out', 'talk.edited.mp4'), 'utf8')).toBe('captioned video')
    expect(readdirSync(join(dir, 'out')).sort()).toEqual([
      'talk.cut.json', 'talk.cut.mp4', 'talk.cut.zoom.json', 'talk.cut.zoom.mp4',
      'talk.cut.zoom.captioned.mp4', 'talk.cut.zoom.captioned.srt', 'talk.cut.zoom.captioned.words.json', 'talk.edited.json', 'talk.edited.mp4',
    ].sort())
  })

  it('follows --style: the cut uses the style and the zoom strength is the style\'s strength', async () => {
    const passes: (readonly string[])[] = []
    const ffmpeg = fakeFfmpeg({
      ...writingFfmpeg(),
      // one pause in the middle, so the second part zooms in and the zoom filter carries the strength
      detectSilence: () => [{ start: 1.5, end: 2.5 }],
      // the cut video is as long as the parts the cut list kept
      probe: (clip) => ({ seconds: clip.endsWith('talk.cut.mp4') ? parseCutList(readFileSync(join(dirname(clip), 'talk.cut.json'), 'utf8')).outputSeconds : 4, fps: 25 }),
      reencode: async (_clip, filters, output) => { if (isZoomPass(filters)) passes.push(filters); writeFileSync(output, isZoomPass(filters) ? 'zoomed video' : 'captioned video') },
    })

    const { dir } = await runEdit(['--style', 'punchy'], { ffmpeg })

    const cutList = parseCutList(readFileSync(join(dir, 'out', 'talk.cut.json'), 'utf8'))
    const plan = planZoom(cutList.parts, { strength: 1.18, focus: DEFAULT_FOCUS })
    expect(plan.stretches.some((stretch) => stretch.to > 1)).toBe(true)
    // the zoom pass rendered punchy's 1.18 when its filters are exactly the zoom filter of that plan
    expect(passes.map((filters) => filters.join(','))).toEqual([zoomFilter(plan, 25)])
    expect(cutList.style).toBe('punchy')
  })

  it('stops at a failing step with that step\'s plain error, keeping the finished steps\' files and making no edited file', async () => {
    const dir = tempDir()
    const deaf = fakeTranscriber([])
    const failure = command(editStep).prepare([join(dir, 'talk.mov'), '--out', join(dir, 'out')]).run({
      ffmpeg: writingFfmpeg(), outputFolder: realOutputFolder, transcriber: deaf,
    })

    await expect(failure).rejects.toThrow(UserError)
    await expect(failure).rejects.toThrow(/no speech I could hear/)
    expect(readdirSync(join(dir, 'out')).sort()).toEqual(['talk.cut.json', 'talk.cut.mp4', 'talk.cut.zoom.json', 'talk.cut.zoom.mp4'])
  })

  it('never overwrites: a file already called <base>.edited.mp4 stays as it was and the new one gets the next name', async () => {
    const dir = tempDir()
    mkdirSync(join(dir, 'out'))
    writeFileSync(join(dir, 'out', 'talk.edited.mp4'), "the owner's own file")

    const prepared = command(editStep).prepare([join(dir, 'talk.mov'), '--out', join(dir, 'out')])
    const final = await prepared.run({ ffmpeg: writingFfmpeg(), outputFolder: realOutputFolder, transcriber: fakeTranscriber(spoken(['hello'])) })

    expect(final).toBe(`Finished: ${join(dir, 'out', 'talk.edited-2.mp4')}`)
    expect(readFileSync(join(dir, 'out', 'talk.edited.mp4'), 'utf8')).toBe("the owner's own file")
    expect(readFileSync(join(dir, 'out', 'talk.edited-2.mp4'), 'utf8')).toBe('captioned video')
  })

  it('refuses an --out that is inside inbox/ before any step makes a file', async () => {
    const dir = tempDir()
    mkdirSync(join(dir, 'inbox'))

    const failure = command(editStep).prepare([join(dir, 'inbox', 'talk.mov'), '--out', join(dir, 'inbox')]).run({
      ffmpeg: writingFfmpeg(), outputFolder: realOutputFolder, transcriber: fakeTranscriber(spoken(['hello'])),
    })

    await expect(failure).rejects.toThrow(/Refusing to write into inbox/)
    expect(readdirSync(join(dir, 'inbox'))).toEqual([])
  })

  it('refuses an --out that is a symlink into inbox/ (a different spelling of the same folder)', async () => {
    const dir = tempDir()
    mkdirSync(join(dir, 'inbox'))
    symlinkSync(join(dir, 'inbox'), join(dir, 'harmless'))

    const failure = command(editStep).prepare([join(dir, 'talk.mov'), '--out', join(dir, 'harmless')]).run({
      ffmpeg: writingFfmpeg(), outputFolder: realOutputFolder, transcriber: fakeTranscriber(spoken(['hello'])),
    })

    await expect(failure).rejects.toThrow(/Refusing to write into inbox/)
    expect(readdirSync(join(dir, 'inbox'))).toEqual([])
  })

  it('Ctrl+C during the zoom pass removes only the zoom step\'s partial files; the cut files stay and no later step starts', async () => {
    const dir = tempDir()
    const stop = new AbortController()
    let burned = false
    const ffmpeg = fakeFfmpeg({
      ...writingFfmpeg(),
      reencode: async (_clip, filters, output) => {
        if (!isZoomPass(filters)) { burned = true; return }
        writeFileSync(output, 'half a zoom'); stop.abort(); throw stop.signal.reason
      },
    })

    const failure = command(editStep).prepare([join(dir, 'talk.mov'), '--out', join(dir, 'out')]).run({
      ffmpeg, outputFolder: realOutputFolder, transcriber: fakeTranscriber(spoken(['hello'])), signal: stop.signal,
    })

    await expect(failure).rejects.toThrow()
    expect(readdirSync(join(dir, 'out')).sort()).toEqual(['talk.cut.json', 'talk.cut.mp4'])
    expect(burned).toBe(false)
  })

  it('Ctrl+C right after the cut finishes starts no zoom: the cut files stay and nothing else is made', async () => {
    const dir = tempDir()
    const stop = new AbortController()
    let zoomed = false
    const ffmpeg = fakeFfmpeg({
      ...writingFfmpeg(),
      render: async (_clip, _plan, output) => { writeFileSync(output, 'cut video'); stop.abort() },
      reencode: async (_clip, filters) => { if (isZoomPass(filters)) zoomed = true },
    })

    const failure = command(editStep).prepare([join(dir, 'talk.mov'), '--out', join(dir, 'out')]).run({
      ffmpeg, outputFolder: realOutputFolder, transcriber: fakeTranscriber(spoken(['hello'])), signal: stop.signal,
    })

    await expect(failure).rejects.toThrow()
    expect(zoomed).toBe(false)
    expect(readdirSync(join(dir, 'out')).sort()).toEqual(['talk.cut.json', 'talk.cut.mp4'])
  })

  it('refuses an unknown style with exit 1 before anything runs, listing the styles', () => {
    let error: unknown
    try { command(editStep).prepare(['talk.mov', '--style', 'turbo']) } catch (caught) { error = caught }

    expect(error).toBeInstanceOf(UserError)
    expect((error as UserError).exitCode).toBe(1)
    expect((error as UserError).message).toContain('calm, normal, punchy')
  })

  it('passes --words to the listening step and applies --fix to the captions it makes', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'words.txt'), 'Pocock\n')
    writeFileSync(join(dir, 'fixes.txt'), 'hello => hi\n')
    const heardWith: (readonly string[])[] = []
    const transcriber: Transcriber = { transcribe: async (_wav, _signal, extraWords) => { heardWith.push(extraWords ?? []); return spoken(['hello', 'there']) } }

    await command(editStep).prepare([join(dir, 'talk.mov'), '--out', join(dir, 'out'), '--words', join(dir, 'words.txt'), '--fix', join(dir, 'fixes.txt')])
      .run({ ffmpeg: writingFfmpeg(), outputFolder: realOutputFolder, transcriber })

    expect(heardWith).toEqual([['Pocock']])
    expect(readFileSync(join(dir, 'out', 'talk.cut.zoom.captioned.srt'), 'utf8')).toContain('hi there')
  })

  it('is a command of the CLI: its words are read by the command table', () => {
    let error: unknown
    try { parseArgs(STEPS, ['edit', 'talk.mov', '--style', 'turbo']) } catch (caught) { error = caught }

    expect((error as UserError).message).toContain('Unknown style "turbo"')
  })

  it('follows a .json style preset given to --style: its cut numbers, zoom strength, caption look and channel words', async () => {
    const dir = tempDir()
    const burned: string[] = []
    const termsHeard: (readonly string[] | undefined)[] = []
    const ffmpeg = fakeFfmpeg({
      ...writingFfmpeg(),
      reencode: async (_clip, filters, output) => {
        const subtitles = subtitlesIn(filters)
        if (subtitles !== undefined) burned.push(readFileSync(subtitles.ass, 'utf8'))
        writeFileSync(output, isZoomPass(filters) ? 'zoomed video' : 'captioned video')
      },
    })
    const transcriber: Transcriber = { transcribe: async (_wav, _signal, _extra, terms) => { termsHeard.push(terms); return spoken(['hello', 'there']) } }

    await command(editStep).prepare([join(dir, 'talk.mov'), '--out', join(dir, 'out'), '--style', SAMPLE_STYLE_PATH]).run({ ffmpeg, outputFolder: realOutputFolder, transcriber })

    const saved = (name: string): Record<string, unknown> => JSON.parse(readFileSync(join(dir, 'out', name), 'utf8')) as Record<string, unknown>
    expect([saved('talk.cut.json').style, saved('talk.cut.json').minSilence, saved('talk.cut.json').padding]).toEqual(['warm', 0.6, 0.15])
    expect(saved('talk.cut.zoom.json').strength).toBe(1.1)
    expect(burned[0]).toContain('Style: Caption,Atkinson Hyperlegible,84,&H00141D2B,')
    expect(termsHeard).toEqual([['Warm Studio', 'AI']])
  })

  it('refuses a --style preset file it cannot read, before anything runs', () => {
    let error: unknown
    try { command(editStep).prepare(['talk.mov', '--style', 'nope-style.json']) } catch (caught) { error = caught }

    expect((error as UserError).exitCode).toBe(1)
    expect((error as UserError).message).toBe('--style: I cannot read nope-style.json. Check the path.')
  })

  it('burns no captions with a style that has none: cut and zoom as before, the zoomed video is the finished one', async () => {
    const dir = tempDir()
    const preset = join(dir, 'plain.style.json')
    writeFileSync(preset, JSON.stringify({ id: 'plain', version: 1, noCaptions: true }))
    const lines: string[] = []

    await command(editStep).prepare([join(dir, 'talk.mov'), '--out', join(dir, 'out'), '--style', preset])
      .run({ ffmpeg: writingFfmpeg(), outputFolder: realOutputFolder, transcriber: fakeTranscriber(spoken(['hello', 'there'])), log: (line) => lines.push(line) })

    expect(lines.filter((line) => line.startsWith('Step '))).toEqual(['Step 1 of 2: cut', 'Step 2 of 2: zoom'])
    expect(readFileSync(join(dir, 'out', 'talk.edited.mp4'), 'utf8')).toBe('zoomed video')
    expect(readdirSync(join(dir, 'out')).sort()).toEqual(['talk.cut.json', 'talk.cut.mp4', 'talk.cut.zoom.json', 'talk.cut.zoom.mp4', 'talk.edited.json', 'talk.edited.mp4'])
  })

  it('refuses --words with a style that has no captions, in plain words, before anything is made (it would do nothing)', () => {
    const dir = tempDir()
    const preset = join(dir, 'plain.style.json')
    writeFileSync(preset, JSON.stringify({ id: 'plain', version: 1, noCaptions: true }))
    writeFileSync(join(dir, 'words.txt'), 'Warm Studio\n')

    const error = (() => { try { command(editStep).prepare([join(dir, 'talk.mov'), '--style', preset, '--words', join(dir, 'words.txt')]) } catch (caught) { return caught } })()

    expect(error).toBeInstanceOf(UserError)
    expect((error as UserError).message).toBe('--words does nothing with the style plain: it has no captions. Leave --words out, or pick a style with captions.')
    expect(readdirSync(dir).sort()).toEqual(['plain.style.json', 'words.txt'])
  })

  it('refuses --fix with a style that has no captions, in plain words', () => {
    const dir = tempDir()
    const preset = join(dir, 'plain.style.json')
    writeFileSync(preset, JSON.stringify({ id: 'plain', version: 1, noCaptions: true }))
    writeFileSync(join(dir, 'fixes.txt'), 'wrong => right\n')

    const error = (() => { try { command(editStep).prepare([join(dir, 'talk.mov'), '--style', preset, '--fix', join(dir, 'fixes.txt')]) } catch (caught) { return caught } })()

    expect((error as UserError).message).toBe('--fix does nothing with the style plain: it has no captions. Leave --fix out, or pick a style with captions.')
  })

  it('does not label the video "captioned" in edited.json when the style has no captions', async () => {
    const dir = tempDir()
    const preset = join(dir, 'plain.style.json')
    writeFileSync(preset, JSON.stringify({ id: 'plain', version: 1, noCaptions: true }))

    await command(editStep).prepare([join(dir, 'talk.mov'), '--out', join(dir, 'out'), '--style', preset])
      .run({ ffmpeg: writingFfmpeg(), outputFolder: realOutputFolder, transcriber: fakeTranscriber(spoken(['hello', 'there'])) })

    const edited = JSON.parse(readFileSync(join(dir, 'out', 'talk.edited.json'), 'utf8')) as Record<string, unknown>
    expect(edited).not.toHaveProperty('captioned')
    expect(edited).toEqual({ source: join(dir, 'talk.mov'), zoomed: join(dir, 'out', 'talk.cut.zoom.mp4') })
  })

  it('with --thumbnails, makes the three thumbnails and the check picture from the finished video, after it is made', async () => {
    const faceFinder = fakeFaceFinder(oneFaceFrames(20))
    const { dir, lines, final } = await runEdit(['--thumbnails'], { faceFinder, cutoutMaker: fakeCutoutMaker() })

    const out = join(dir, 'out')
    expect(faceFinder.videos).toEqual([join(out, 'talk.edited.mp4')])
    expect(readdirSync(out).filter((name) => name.includes('.thumb.')).sort()).toEqual(['talk.edited.thumb.1.png', 'talk.edited.thumb.2.png', 'talk.edited.thumb.3.png', 'talk.edited.thumb.check.png', 'talk.edited.thumb.json'])
    expect(lines.at(-2)).toBe('Thumbnails')
    expect(lines.at(-1)).toMatch(/^Thumbnails for "hello": /)
    expect(final).toBe(`Finished: ${join(out, 'talk.edited.mp4')}`)
  }, 60_000)

  it('with --thumbnails, checks the face finder and the cutout maker before editing: a missing one stops it before any file is made', async () => {
    const dir = tempDir()
    const missing = new SetupError('MediaPipe is not installed. Install it with: pip install mediapipe')
    const cutoutMaker = { ...fakeCutoutMaker(), check: async () => { throw missing } }
    const prepared = command(editStep).prepare([join(dir, 'talk.mov'), '--out', join(dir, 'out'), '--thumbnails'])

    const failure = await prepared.run({
      ffmpeg: writingFfmpeg(), outputFolder: realOutputFolder, transcriber: fakeTranscriber(spoken(['hello', 'there'])),
      faceFinder: fakeFaceFinder(oneFaceFrames(20)), cutoutMaker,
    }).catch((error: unknown) => error)

    expect(failure).toBe(missing)
    expect(readdirSync(dir)).toEqual([])
  })

  it('with --thumbnails, a thumbnail failure after the edit still says where the finished video is, then gives the failure', async () => {
    const broken = new UserError('The cutout could not cut the person out of the frame.', 2)
    const cutoutMaker = { ...fakeCutoutMaker(), cutOut: async () => { throw broken } }
    const dir = tempDir()
    const lines: string[] = []
    const prepared = command(editStep).prepare([join(dir, 'talk.mov'), '--out', join(dir, 'out'), '--thumbnails'])

    const failure = await prepared.run({
      ffmpeg: writingFfmpeg(), outputFolder: realOutputFolder, transcriber: fakeTranscriber(spoken(['hello', 'there'])),
      faceFinder: fakeFaceFinder(oneFaceFrames(20)), cutoutMaker, log: (line) => lines.push(line),
    }).catch((error: unknown) => error)

    expect(failure).toBe(broken)
    expect(lines.at(-1)).toBe(`Finished: ${join(dir, 'out', 'talk.edited.mp4')} (the thumbnails were not made)`)
    expect(readFileSync(join(dir, 'out', 'talk.edited.mp4'), 'utf8')).toBe('captioned video')
  })

  it('with --thumbnails --title, the thumbnails use the given title', async () => {
    const { lines } = await runEdit(['--thumbnails', '--title', 'Ship it today'], { faceFinder: fakeFaceFinder(oneFaceFrames(20)), cutoutMaker: fakeCutoutMaker() })

    expect(lines.at(-1)).toMatch(/^Thumbnails for "Ship it today": /)
  }, 60_000)

  it('refuses --title without --thumbnails, in plain words (it would do nothing)', () => {
    const error = (() => { try { command(editStep).prepare(['talk.mov', '--title', 'Ship it today']) } catch (caught) { return caught } })()

    expect(error).toBeInstanceOf(UserError)
    expect((error as UserError).message).toBe('--title is the thumbnails\' title, so it does nothing without --thumbnails. Add --thumbnails, or leave --title out.')
  })
})
