import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { LearnedPreset } from '../src/domain/learn-style.ts'
import { writeFakeModel, writeFakeTranscriber } from '../src/testing/fake-transcriber.ts'
import { makeClip } from '../src/testing/make-clip.ts'
import { runCli, useTempDirs } from '../src/testing/run-cli.ts'
import { spoken } from '../src/testing/words.ts'

const FONT = resolve(import.meta.dirname, '../assets/fonts/AtkinsonHyperlegible-Bold.ttf')

/** Text on screen from `from` to `to` seconds; a newline makes a second line in the same box. */
interface Shown { readonly text: string; readonly from: number; readonly to: number }

/** How the text is drawn: its em in pixels on a 960 x 540 frame, and where its middle sits (a share of the height from the top). */
interface Drawn { readonly fontPx: number; readonly centreY: number }

/** Captions we did not make: white text on one dark box (drawtext), changing as `shown` says, on a flat blue 960 x 540 picture. */
function captionedClip(dir: string, shown: readonly Shown[], { fontPx, centreY }: Drawn): string {
  const filters = shown.map(({ text, from, to }, i) => {
    const textFile = join(dir, `caption-${i}.txt`)
    writeFileSync(textFile, text)
    return `drawtext=fontfile=${FONT}:textfile=${textFile}:fontsize=${fontPx}:fontcolor=white:line_spacing=4:box=1:boxcolor=0x1E1E24:boxborderw=12`
      + `:x=(w-text_w)/2:y=h*${centreY}-text_h/2:enable='between(t,${from},${to - 0.01})'`
  })
  const seconds = Math.max(...shown.map(({ to }) => to))
  const references = join(dir, 'references')
  mkdirSync(references)
  return makeClip(references, 'theirs.mp4', [{ kind: 'tone', seconds }], { videoSource: `color=c=0x335577:size=960x540:rate=25,${filters.join(',')}` })
}

/** Learns from the folder holding `clip`; gives the preset and the report. */
function learnFrom(dir: string, clip: string): { readonly preset: LearnedPreset; readonly report: string } {
  const env = { ...process.env, VE_PYTHON: writeFakeTranscriber(dir, spoken(['hello', 'there'])), VE_WHISPER_MODEL: writeFakeModel(dir) }
  const learned = runCli(['learn', resolve(clip, '..'), '--name', 'theirs', '--out', join(dir, 'learned')], { cwd: dir, env })
  expect(learned.status, learned.stderr).toBe(0)
  return { preset: JSON.parse(readFileSync(join(dir, 'learned', 'theirs.style.json'), 'utf8')) as LearnedPreset, report: readFileSync(join(dir, 'learned', 'theirs.style.md'), 'utf8') }
}

/** Twelve captions of three words, one second each. */
const THREE_WORDS = ['so today we', 'learn how the', 'editor reads', 'every frame', 'it has seen', 'and then it', 'copies the', 'look of them', 'with no help', 'from anyone', 'at all today', 'thank you all']

describe('learn captions we did not make (end to end, fake transcriber)', () => {
  const tempDir = useTempDirs('learn-odd-captions-e2e-')

  it('reads two-line captions in one box line by line: the size of one line, and says they are two lines', () => {
    const dir = tempDir()
    const twoLines = THREE_WORDS.map((words, i) => ({ text: words.replace(' ', '\n'), from: i, to: i + 1 }))

    const { preset, report } = learnFrom(dir, captionedClip(dir, twoLines, { fontPx: 36, centreY: 0.8 }))

    // 36 px on a 540-high frame is 72 px on a 1080-high one
    expect(Math.abs((preset.caption?.landscape?.sizePx ?? NaN) / 72 - 1), report).toBeLessThanOrEqual(0.1)
    expect(report).toContain('most captions in theirs.mp4 are two lines')
  }, 120_000)

  it('reads three centred chapter titles, 4 s each, as titles, not captions', () => {
    const dir = tempDir()
    const titles = ['Chapter one: why', 'Chapter two: how it works', 'Chapter three: next'].map((text, i) => ({ text, from: 4 * i, to: 4 * i + 4 }))

    const { preset, report } = learnFrom(dir, captionedClip(dir, titles, { fontPx: 48, centreY: 0.5 }))

    expect(preset.caption, report).toBeUndefined()
    expect(report).toContain('- Captions: none seen, so the caption look comes from normal')
    expect(report).toContain('Titles seen in theirs.mp4 (text that stays more than 3 s is a title, not a caption).')
  }, 120_000)

  it('learns captions near the top of the screen, but marks their height unsure (an unusual position)', () => {
    const dir = tempDir()
    const atTop = THREE_WORDS.map((text, i) => ({ text, from: i, to: i + 1 }))

    const { preset, report } = learnFrom(dir, captionedClip(dir, atTop, { fontPx: 36, centreY: 0.09 }))

    expect(Math.abs((preset.caption?.landscape?.centerY ?? NaN) - 0.09), report).toBeLessThanOrEqual(0.03)
    expect(report).toMatch(/Unsure in theirs\.mp4: caption height \(unusual position: \d+% down, above the middle of the screen\)/)
  }, 120_000)
})
