import { mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { realOutputFolder } from '../../adapters/output-folder.ts'
import { SetupError, UserError } from '../../domain/user-error.ts'
import { describe, expect, it } from 'vitest'
import { calmReference } from '../../testing/calm-reference.ts'
import { fakeOutputFolder, fakeTranscriber } from '../../testing/fakes.ts'
import { useTempDirs } from '../../testing/run-cli.ts'
import { spoken } from '../../testing/words.ts'
import { otherFrame, sceneFrame } from '../../testing/punch-frames.ts'
import { parseStepArgs, type StepEnv } from '../step.ts'
import { compareStep } from './compare-step.ts'

describe('compareStep.run', () => {
  const tempDir = useTempDirs('compare-step-')

  /** A folder holding mine.mp4 (its bytes are never read: the fake ffmpeg answers), and the env that measures it with real output folders. */
  function setup(): { readonly dir: string; readonly video: string; readonly env: StepEnv } {
    const dir = tempDir()
    const video = join(dir, 'mine.mp4')
    writeFileSync(video, 'x')
    return { dir, video, env: { ffmpeg: calmReference(), outputFolder: realOutputFolder, transcriber: fakeTranscriber(spoken(['word'])) } }
  }

  it('measures the video, compares it with the style, and writes nothing without --out', async () => {
    const video = join(tempDir(), 'mine.mp4')
    writeFileSync(video, 'x')
    const output = fakeOutputFolder()

    const result = await compareStep.run(parseStepArgs(compareStep, [video, '--style', 'calm']), { ffmpeg: calmReference(), outputFolder: () => output, transcriber: fakeTranscriber(spoken(['word'])) })

    expect(result.comparison.rows.slice(0, 2).map((row) => [row.what, row.video, row.verdict])).toEqual([['pause kept at a cut', '0.4 s', 'close'], ['punch-in zoom', '6% closer', 'close']])
    expect(output.events.filter((event) => event.startsWith('claim') || event.startsWith('commit'))).toEqual([])
  })

  it('writes a .compare.md report into --out when asked, and only there', async () => {
    const dir = tempDir()
    const video = join(dir, 'mine.mp4')
    writeFileSync(video, 'x')
    const out = join(dir, 'reports')

    const result = await compareStep.run(parseStepArgs(compareStep, [video, '--style', 'punchy', '--out', out]), { ffmpeg: calmReference(), outputFolder: realOutputFolder, transcriber: fakeTranscriber(spoken(['word'])) })

    expect(result.reportPath).toBe(join(out, 'mine.compare.md'))
    expect(readFileSync(join(out, 'mine.compare.md'), 'utf8')).toContain('mine.mp4 against punchy')
    expect(readdirSync(out).sort()).toEqual(['mine.compare.json', 'mine.compare.md'])
    expect(readdirSync(dir).sort()).toEqual(['mine.mp4', 'reports'])
  })

  it('refuses a --out inside inbox/, and one that is a link into it, before writing anything', async () => {
    const { dir, video, env } = setup()
    mkdirSync(join(dir, 'inbox'))
    symlinkSync(join(dir, 'inbox'), join(dir, 'looks-harmless'))

    for (const out of [join(dir, 'inbox'), join(dir, 'looks-harmless'), join(dir, 'reports', '..', 'inbox')]) {
      await expect(compareStep.run(parseStepArgs(compareStep, [video, '--style', 'calm', '--out', out]), env)).rejects.toBeInstanceOf(UserError)
    }
    expect(readdirSync(join(dir, 'inbox'))).toEqual([])
  })

  it('never overwrites: a second compare into the same folder gets the next free name', async () => {
    const { dir, video, env } = setup()
    const args = parseStepArgs(compareStep, [video, '--style', 'calm', '--out', join(dir, 'reports')])

    const first = await compareStep.run(args, env)
    const second = await compareStep.run(args, env)

    expect([first.reportPath, second.reportPath]).toEqual([join(dir, 'reports', 'mine.compare.md'), join(dir, 'reports', 'mine.compare-2.md')])
  })

  it('says plainly when the video cannot be read (exit 1), and writes nothing', async () => {
    const { dir, video, env } = setup()
    const broken: StepEnv = { ...env, ffmpeg: calmReference({ probe: () => { throw new Error('moov atom not found') } }) }

    const run = compareStep.run(parseStepArgs(compareStep, [video, '--style', 'calm', '--out', join(dir, 'reports')]), broken)

    await expect(run).rejects.toMatchObject({ exitCode: 1, message: expect.stringContaining('mine.mp4 is not a video I can read') })
    expect(readdirSync(dir).sort()).toEqual(['mine.mp4'])
  })

  it('scores a video whose frames show no captions as "no captions", not "not seen"', async () => {
    const { video, env } = setup()

    const { comparison } = await compareStep.run(parseStepArgs(compareStep, [video, '--style', 'calm']), env)

    expect(comparison.rows.find((row) => row.what === 'caption height')).toMatchObject({ video: 'no captions', verdict: 'add captions' })
  })

  it('scores a video whose cuts are all hard cuts (no punch-in) as "no zoom"', async () => {
    const { video, env } = setup()
    const hardCuts: StepEnv = { ...env, ffmpeg: calmReference({ greyFrame: (_clip, seconds) => ([5.2, 10.1, 20.04].some((cut) => seconds > cut - 1 / 25 && seconds <= cut) ? otherFrame() : sceneFrame()) }) }

    const { comparison } = await compareStep.run(parseStepArgs(compareStep, [video, '--style', 'calm']), hardCuts)

    expect(comparison.rows.find((row) => row.what === 'punch-in zoom')).toMatchObject({ video: 'no zoom', verdict: 'add punch-in zooms' })
  })

  it('stops with the tool\'s own sentence when ffprobe is missing, instead of calling the video unreadable', async () => {
    const { video, env } = setup()
    const missing = new SetupError('ffprobe is not installed or not on PATH. Install ffmpeg and try again.')

    const run = compareStep.run(parseStepArgs(compareStep, [video, '--style', 'calm']), { ...env, ffmpeg: calmReference({ probe: () => { throw missing } }) })

    await expect(run).rejects.toBe(missing)
  })

  it('gives two compares running at once different report names', async () => {
    const { dir, video, env } = setup()
    const args = parseStepArgs(compareStep, [video, '--style', 'calm', '--out', join(dir, 'reports')])

    const both = await Promise.all([compareStep.run(args, env), compareStep.run(args, env)])

    expect(both.map((result) => result.reportPath).sort()).toEqual([join(dir, 'reports', 'mine.compare-2.md'), join(dir, 'reports', 'mine.compare.md')])
  })
})

describe('compareStep.parse', () => {
  const tempDir = useTempDirs('compare-parse-')

  it('asks for --style when it is not given, and for a video that is there', () => {
    const dir = tempDir()
    const video = join(dir, 'mine.mp4')
    writeFileSync(video, 'x')

    expect(() => parseStepArgs(compareStep, [video])).toThrow(/compare needs --style/)
    expect(() => parseStepArgs(compareStep, [join(dir, 'gone.mp4'), '--style', 'calm'])).toThrow(/cannot read the video/)
  })
})
