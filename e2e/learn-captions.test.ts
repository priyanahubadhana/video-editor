import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LANDSCAPE_LAYOUT, SHORTS_LAYOUT } from '../src/domain/caption-style.ts'
import type { LearnedPreset } from '../src/domain/learn-style.ts'
import { deltaE } from '../src/testing/delta-e.ts'
import { writeFakeModel, writeFakeTranscriber } from '../src/testing/fake-transcriber.ts'
import { makeClip, type ToneOrSilence } from '../src/testing/make-clip.ts'
import { runCli, useTempDirs } from '../src/testing/run-cli.ts'
import { spoken } from '../src/testing/words.ts'

const sha = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex')

/** A still, busy picture (the first frame of testsrc2, held), of the given size. */
const still = (width: number, height: number): string => `testsrc2=size=${width}x${height}:rate=25,trim=end_frame=1,loop=loop=-1:size=1,setpts=N/25/TB`

/** About 11 s of "speech" in five stretches with pauses between them. */
const TALK: readonly ToneOrSilence[] = [
  { kind: 'tone', seconds: 1.2 }, { kind: 'silence', seconds: 1 }, { kind: 'tone', seconds: 1.6 }, { kind: 'silence', seconds: 1.2 },
  { kind: 'tone', seconds: 1.4 }, { kind: 'silence', seconds: 1 }, { kind: 'tone', seconds: 1.8 }, { kind: 'silence', seconds: 1.12 }, { kind: 'tone', seconds: 1.2 },
]

/** Words of many lengths, so each caption line has its own width. */
const WORDS = spoken('So today I want to show you how a tiny editor learns the look of captions from frames it has never seen before and then copies it'.split(' '))

/** A caption look a preset can set: the colours, and where captions sit in each layout. */
interface Look { readonly pill: string; readonly ink: string; readonly active: string; readonly landscapeY: number; readonly shortsY: number }
const BRAND: Look = { pill: '#F7F0E1', ink: '#1B1F2E', active: '#3A3566', landscapeY: 0.83, shortsY: 0.55 }
const LANDSCAPE = { width: 960, height: 540 } as const
const PORTRAIT = { width: 540, height: 960 } as const
const DARK: Look = { pill: '#1E1E24', ink: '#FFFFFF', active: '#FFD84D', landscapeY: 0.7, shortsY: 0.7 }

describe('learn captions (end to end, fake transcriber)', () => {
  const tempDir = useTempDirs('learn-captions-e2e-')

  /** Edits a still clip of `size` with captions in `look`, then learns from the edit; gives the learned preset and report. */
  function learnBack(look: Look, size: { readonly width: number; readonly height: number }, name: string): { readonly preset: LearnedPreset; readonly report: string } {
    const dir = tempDir()
    const env = { ...process.env, VE_PYTHON: writeFakeTranscriber(dir, WORDS), VE_WHISPER_MODEL: writeFakeModel(dir) }
    const stylePath = join(dir, 'look.style.json')
    writeFileSync(stylePath, JSON.stringify({ id: 'look', version: 1, caption: { colours: { pill: look.pill, ink: look.ink, active: look.active, underline: look.active }, landscape: { centerY: look.landscapeY }, shorts: { centerY: look.shortsY } } }))
    const clip = makeClip(dir, `${name}.mp4`, TALK, { videoSource: still(size.width, size.height) })
    const edited = runCli(['edit', clip, '--style', stylePath, '--out', join(dir, 'edits')], { cwd: dir, env })
    expect(edited.status, edited.stderr).toBe(0)
    const references = join(dir, 'styles', name)
    mkdirSync(references, { recursive: true })
    copyFileSync(join(dir, 'edits', `${name}.edited.mp4`), join(references, 'talk.mp4'))

    const learned = runCli(['learn', references, '--name', 'learned', '--out', join(dir, 'learned')], { cwd: dir, env })

    expect(learned.status, learned.stderr).toBe(0)
    return { preset: JSON.parse(readFileSync(join(dir, 'learned', 'learned.style.json'), 'utf8')) as LearnedPreset, report: readFileSync(join(dir, 'learned', 'learned.style.md'), 'utf8') }
  }

  it.each([
    ['brand cream and ink, landscape', BRAND, LANDSCAPE, 'landscape', BRAND.landscapeY],
    ['brand cream and ink, Shorts', BRAND, PORTRAIT, 'shorts', BRAND.shortsY],
    ['white on a dark box at 70%, landscape', DARK, LANDSCAPE, 'landscape', DARK.landscapeY],
    ['white on a dark box at 70%, Shorts', DARK, PORTRAIT, 'shorts', DARK.shortsY],
  ] as const)('learns %s back from our own render: height within 3%, colours within ΔE 10, size within 10%, words at a time', (_what, look, size, layout, centerY) => {
    const { preset } = learnBack(look, size, 'talk')

    const learned = preset.caption?.[layout]
    expect(learned, JSON.stringify(preset)).toBeDefined()
    expect(Math.abs((learned?.centerY ?? NaN) - centerY)).toBeLessThanOrEqual(0.03)
    expect(deltaE(preset.caption?.colours.pill ?? '#000000', look.pill)).toBeLessThan(10)
    expect(deltaE(preset.caption?.colours.ink ?? '#000000', look.ink)).toBeLessThan(10)
    const truth = layout === 'shorts' ? SHORTS_LAYOUT : LANDSCAPE_LAYOUT
    expect(Math.abs((learned?.sizePx ?? NaN) / truth.sizePx - 1)).toBeLessThanOrEqual(0.1)
    expect(learned?.limits.maxWords).toBe(truth.limits.maxWords)
  }, 180_000)

  it('sees no captions in raw footage, and leaves it as it was', () => {
    const dir = tempDir()
    const env = { ...process.env, VE_PYTHON: writeFakeTranscriber(dir, WORDS), VE_WHISPER_MODEL: writeFakeModel(dir) }
    const references = join(dir, 'raw')
    mkdirSync(references)
    const clip = makeClip(references, 'talk.mp4', TALK)
    const before = sha(clip)

    const learned = runCli(['learn', references, '--name', 'raw-learned', '--out', join(dir, 'learned')], { cwd: dir, env })

    expect(learned.status, learned.stderr).toBe(0)
    const preset = JSON.parse(readFileSync(join(dir, 'learned', 'raw-learned.style.json'), 'utf8')) as LearnedPreset
    expect(preset.caption).toBeUndefined()
    expect(readFileSync(join(dir, 'learned', 'raw-learned.style.md'), 'utf8')).toContain('- Captions: none seen')
    expect(sha(clip)).toBe(before)
  }, 120_000)
})
