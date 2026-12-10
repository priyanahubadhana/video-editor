import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { textWidthPx } from '../src/domain/caption-style.ts'
import { buildAss } from '../src/render/captions-ass.ts'
import { useTempDirs } from '../src/testing/run-cli.ts'

const WIDTH = 1920
const HEIGHT = 1080

/** Renders one caption line over a mid-grey picture with real ffmpeg and returns the grey values (0..255) of the frame, row by row. */
function renderFrame(dir: string, text: string): Uint8Array {
  const fonts = join(dir, 'fonts')
  mkdirSync(fonts)
  copyFileSync(join(import.meta.dirname, '../assets/fonts/AtkinsonHyperlegible-Bold.ttf'), join(fonts, 'AtkinsonHyperlegible-Bold.ttf'))
  const ass = join(dir, 'captions.ass')
  writeFileSync(ass, buildAss([{ text, start: 0, end: 1, words: [] }], { width: WIDTH, height: HEIGHT }))
  const raw = execFileSync('ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', `color=c=0x808080:s=${WIDTH}x${HEIGHT}:d=1:r=25`,
    '-vf', `ass=filename=${ass}:fontsdir=${fonts},format=gray`, '-frames:v', '1', '-f', 'rawvideo', 'pipe:1',
  ], { maxBuffer: 1 << 28 })
  return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
}

/** The box around every pixel that is darker than `limit` (the ink), or lighter than `lightLimit` when given (the pill). */
function boxOf(frame: Uint8Array, test: (grey: number) => boolean): { left: number; right: number; top: number; bottom: number } {
  const box = { left: WIDTH, right: -1, top: HEIGHT, bottom: -1 }
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (!test(frame[y * WIDTH + x] ?? 0)) continue
      box.left = Math.min(box.left, x); box.right = Math.max(box.right, x)
      box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y)
    }
  }
  return box
}

describe('how a rendered caption looks (real ffmpeg and libass)', () => {
  const tempDir = useTempDirs('caption-look-')

  it('the text is 72 px (its width matches the font at 72 px) and its middle sits at 83% of the height, in the middle of the picture', () => {
    const frame = renderFrame(tempDir(), 'Hey everyone, welcome')

    const ink = boxOf(frame, (grey) => grey < 60) // ink #1B1F2E is about 30; the pill is about 240; the picture 128
    const inkWidth = ink.right - ink.left
    expect(inkWidth / textWidthPx('Hey everyone, welcome', 72)).toBeGreaterThan(0.95)
    expect(inkWidth / textWidthPx('Hey everyone, welcome', 72)).toBeLessThan(1.02)
    expect((ink.left + ink.right) / 2).toBeCloseTo(WIDTH / 2, -1)
    expect(Math.abs((ink.top + ink.bottom) / 2 - 0.83 * HEIGHT)).toBeLessThan(10)
  })

  it('the cream pill reaches at least 20 px past the text on every side and stays inside the picture', () => {
    const frame = renderFrame(tempDir(), 'Hey everyone, welcome')

    const ink = boxOf(frame, (grey) => grey < 60)
    const pill = boxOf(frame, (grey) => grey > 200) // cream #F7F0E1 is about 240; the picture is 128
    expect(ink.left - pill.left).toBeGreaterThanOrEqual(20)
    expect(pill.right - ink.right).toBeGreaterThanOrEqual(20)
    expect(ink.top - pill.top).toBeGreaterThanOrEqual(20)
    expect(pill.bottom - ink.bottom).toBeGreaterThanOrEqual(20)
    expect(pill.bottom).toBeLessThan(HEIGHT)
  })
})
