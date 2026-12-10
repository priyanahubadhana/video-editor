import { describe, expect, it } from 'vitest'
import type { CaptionLine } from '../domain/caption-lines.ts'
import { CAPTION_COLOURS, LINE_BOX_EM, PILL, textWidthPx } from '../domain/caption-style.ts'
import { buildAss } from './captions-ass.ts'

const line = (text: string, start: number, end: number): CaptionLine => ({ text, start, end, words: [] })
const HD = { width: 1920, height: 1080 }
const SHORTS = { width: 1080, height: 1920 }

/** The cream pill rows (not the underline bars). */
const pillRows = (ass: string): string[] => ass.split('\n').filter((r) => r.startsWith('Dialogue: 0,') && r.includes('\\1c&HE1F0F7&'))

/** A two-word Shorts line that needs about `share` of the 96 px size to fit x 110-830 (found by search, so no hand-measured magic). */
function shortsLineNeeding(share: number): CaptionLine {
  let best: { text: string; error: number } = { text: '', error: Infinity }
  for (let wide = 1; wide <= 8; wide++) for (let narrow = 0; narrow <= 30; narrow++) {
    const text = `${'m'.repeat(wide)} ${'i'.repeat(narrow + 1)}`
    const needed = 720 / (textWidthPx(text, 1) + 2 * PILL.padX) / 96
    if (Math.abs(needed - share) < best.error) best = { text, error: Math.abs(needed - share) }
  }
  expect(best.error).toBeLessThan(0.006)
  const [first = '', second = ''] = best.text.split(' ')
  return { text: best.text, start: 0, end: 1, words: [{ text: first, start: 0, end: 0.5 }, { text: second, start: 0.5, end: 1 }] }
}

/** Where a line's pill and text land on screen, read back from the ASS (the text's em comes from the style its row names). */
function placed(ass: string): { pillLeft: number; pillRight: number; textLeft: number; textRight: number } {
  const rows = ass.split('\n')
  const pillRow = rows.find((r) => r.startsWith('Dialogue: 0,')) ?? ''
  const textRow = rows.find((r) => r.startsWith('Dialogue: 1,')) ?? ''
  const [px = 0] = /\\pos\((-?\d+),/.exec(pillRow)?.slice(1).map(Number) ?? []
  const xs = [...pillRow.slice(pillRow.indexOf('\\p1}')).matchAll(/(-?\d+) (-?\d+)/g)].map((m) => Number(m[1]))
  const styleName = textRow.split(',')[3] ?? ''
  const style = rows.find((r) => r.startsWith(`Style: ${styleName},`)) ?? ''
  const em = Number(style.split(',')[2]) / LINE_BOX_EM
  const [tx = 0] = /\\pos\((-?\d+),/.exec(textRow)?.slice(1).map(Number) ?? []
  const text = textRow.slice(textRow.indexOf('}') + 1)
  const width = textWidthPx(text, em)
  return { pillLeft: px + Math.min(...xs), pillRight: px + Math.max(...xs), textLeft: tx - width / 2, textRight: tx + width / 2 }
}

describe('buildAss', () => {
  it('sets the canvas to the video size and styles the text Atkinson Hyperlegible Bold 72 px in ink, centred', () => {
    const ass = buildAss([line('Hey everyone,', 0.5, 1.25)], HD)

    expect(ass).toContain('PlayResX: 1920')
    expect(ass).toContain('PlayResY: 1080')
    const style = ass.split('\n').find((row) => row.startsWith('Style: Caption,'))
    const fields = (style ?? '').replace('Style: ', '').split(',')
    expect(fields[1]).toBe('Atkinson Hyperlegible')
    expect(fields[2]).toBe('89') // 72 px em = 72 x 1.24 (the font's line box) in ASS size units; see the render test
    expect(fields[3]).toBe('&H002E1F1B') // ink #1B1F2E, ASS writes blue-green-red
    expect(fields[7]).toBe('-1') // bold
  })

  it('shows each line as text centred at 83% of the height, between its start and end in H:MM:SS.cc', () => {
    const ass = buildAss([line('Hey everyone,', 0.5, 1.25), line('welcome back', 3725.0049, 3726)], HD)

    const texts = ass.split('\n').filter((row) => row.startsWith('Dialogue: 1,'))
    expect(texts).toEqual([
      'Dialogue: 1,0:00:00.50,0:00:01.25,Caption,,0,0,0,,{\\an5\\pos(960,896)}Hey everyone,',
      'Dialogue: 1,1:02:05.00,1:02:06.00,Caption,,0,0,0,,{\\an5\\pos(960,896)}welcome back',
    ])
  })

  it('draws a cream pill behind each line, centred on the text and wider than it, same times', () => {
    const ass = buildAss([line('welcome back', 3, 4)], HD)

    const pills = ass.split('\n').filter((row) => row.startsWith('Dialogue: 0,'))
    expect(pills).toHaveLength(1)
    const [, start, end, text = ''] = /^Dialogue: 0,([^,]+),([^,]+),Caption,,0,0,0,,(.*)$/.exec(pills[0] ?? '') ?? []
    expect([start, end]).toEqual(['0:00:03.00', '0:00:04.00'])
    expect(text).toContain('\\1c&HE1F0F7&') // cream #F7F0E1
    const [left, top] = /\\pos\((-?\d+),(-?\d+)\)/.exec(text)?.slice(1).map(Number) ?? []
    const drawing = text.slice(text.indexOf('}') + 1)
    const xs = [...drawing.matchAll(/(-?\d+) (-?\d+)/g)].map((m) => Number(m[1]))
    const ys = [...drawing.matchAll(/(-?\d+) (-?\d+)/g)].map((m) => Number(m[2]))
    const width = Math.max(...xs) - Math.min(...xs)
    const height = Math.max(...ys) - Math.min(...ys)
    expect(width).toBeGreaterThan(textWidthPx('welcome back', 72) + 40)
    expect((left ?? 0) + Math.min(...xs) + width / 2).toBeCloseTo(960, -1)
    expect((top ?? 0) + Math.min(...ys) + height / 2).toBeCloseTo(896, -1)
    expect(height).toBeGreaterThan(72)
  })

  it('turns the spoken word violet exactly while it is spoken, ink otherwise', () => {
    const words = [{ text: 'welcome', start: 1, end: 1.4 }, { text: 'back', start: 1.5, end: 1.9 }]
    const ass = buildAss([{ text: 'welcome back', start: 1, end: 2, words }], HD)

    const lit = ass.split('\n').filter((row) => row.startsWith('Dialogue: 1,') && row.includes('\\1c&H66353A&')) // violet #3A3566, written blue-green-red
    expect(lit.map((row) => [...row.split(',').slice(1, 3), /\\1c&H66353A&\}(\w+)/.exec(row)?.[1]])).toEqual([
      ['0:00:01.00', '0:00:01.40', 'welcome'],
      ['0:00:01.50', '0:00:01.90', 'back'],
    ])
  })

  it('draws a lavender underline under the spoken word only, inside that word\'s own width, same times', () => {
    const words = [{ text: 'welcome', start: 1, end: 1.4 }, { text: 'back', start: 1.5, end: 1.9 }]
    const ass = buildAss([{ text: 'welcome back', start: 1, end: 2, words }], HD)

    const bars = ass.split('\n').filter((row) => row.includes('\\1c&HEAA6B9&')) // lavender edge #B9A6EA
    expect(bars.map((row) => row.split(',').slice(1, 3))).toEqual([['0:00:01.00', '0:00:01.40'], ['0:00:01.50', '0:00:01.90']])
    const lineLeft = 960 - textWidthPx('welcome back', 72) / 2
    const spans = bars.map((row) => {
      const [x = 0, y = 0] = /\\pos\((-?\d+),(-?\d+)\)/.exec(row)?.slice(1).map(Number) ?? []
      const drawing = row.slice(row.indexOf('\\p1}') + 4)
      const xs = [...drawing.matchAll(/(-?\d+) (-?\d+)/g)].map((m) => Number(m[1]))
      return { left: x + Math.min(...xs), right: x + Math.max(...xs), y }
    })
    const first = { left: lineLeft, right: lineLeft + textWidthPx('welcome', 72) }
    const second = { left: lineLeft + textWidthPx('welcome ', 72), right: lineLeft + textWidthPx('welcome back', 72) }
    expect(spans[0]?.left).toBeCloseTo(first.left, -1)
    expect(spans[0]?.right).toBeCloseTo(first.right, -1)
    expect(spans[1]?.left).toBeCloseTo(second.left, -1)
    expect(spans[1]?.right).toBeCloseTo(second.right, -1)
    expect(spans[0]?.y).toBeGreaterThan(896) // under the text's middle
  })

  it.each([['Hi'], ['Prompt to Product, AI'], ['WWW MMM WWW']])('fits the pill around "%s" with at least 0.4 em of padding on both sides', (text) => {
    const ass = buildAss([line(text, 0, 1)], HD)

    const row = ass.split('\n').find((r) => r.startsWith('Dialogue: 0,')) ?? ''
    const [left = 0] = /\\pos\((-?\d+),/.exec(row)?.slice(1).map(Number) ?? []
    const xs = [...row.slice(row.indexOf('\\p1}')).matchAll(/(-?\d+) (-?\d+)/g)].map((m) => Number(m[1]))
    const pillLeft = left + Math.min(...xs)
    const pillRight = left + Math.max(...xs)
    const textWidth = textWidthPx(text, 72)
    const textLeft = 960 - textWidth / 2
    expect(textLeft - pillLeft).toBeGreaterThanOrEqual(0.4 * 72)
    expect(pillRight - (textLeft + textWidth)).toBeGreaterThanOrEqual(0.4 * 72)
  })

  it('is calm: no scale, rotation, fade or animation tags anywhere', () => {
    const words = [{ text: 'welcome', start: 1, end: 1.4 }, { text: 'back', start: 1.5, end: 1.9 }]
    const ass = buildAss([{ text: 'welcome back', start: 1, end: 2, words }], HD)

    expect(ass).not.toMatch(/\\(t|fscx|fscy|fsc|fs|fr[xyz]?|fad|fade|move|blur|be)[\d(,\\]/)
  })

  it('keeps ink and violet text readable on the cream pill (contrast 7:1 or better)', () => {
    const luminance = (hex: string): number => {
      const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const contrast = (a: string, b: string): number => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05)

    expect(contrast(CAPTION_COLOURS.ink, CAPTION_COLOURS.pill)).toBeGreaterThanOrEqual(7)
    expect(contrast(CAPTION_COLOURS.active, CAPTION_COLOURS.pill)).toBeGreaterThanOrEqual(7)
  })

  it('shrinks one very long word until pill and text sit inside the 5% safe margins of the frame', () => {
    const ass = buildAss([line('W'.repeat(30), 0, 1)], HD)

    const spot = placed(ass)
    expect(spot.pillLeft).toBeGreaterThanOrEqual(96) // 5% of 1920
    expect(spot.pillRight).toBeLessThanOrEqual(1824)
    expect(spot.textLeft).toBeGreaterThanOrEqual(96)
    expect(spot.textRight).toBeLessThanOrEqual(1824)
  })

  it('fits a line into a safe-area box given by the caller (Shorts: x 110 to 830 of 1080), centred in that box', () => {
    const ass = buildAss([line('Prompt to Product, AI', 0, 1)], { width: 1080, height: 1920 }, { safeArea: { left: 110, right: 830 } })

    const spot = placed(ass)
    expect(spot.pillLeft).toBeGreaterThanOrEqual(110)
    expect(spot.pillRight).toBeLessThanOrEqual(830)
    expect((spot.pillLeft + spot.pillRight) / 2).toBeCloseTo(470, -1)
  })

  it('underlines only the letters of the spoken word, not the comma after it', () => {
    const words = [{ text: 'Hey', start: 0, end: 0.4 }, { text: 'everyone,', start: 0.5, end: 1 }]
    const ass = buildAss([{ text: 'Hey everyone,', start: 0, end: 1, words }], HD)

    const bar = ass.split('\n').filter((row) => row.includes('\\1c&HEAA6B9&')).find((row) => row.includes('0:00:00.50')) ?? ''
    const [x = 0] = /\\pos\((-?\d+),/.exec(bar)?.slice(1).map(Number) ?? []
    const xs = [...bar.slice(bar.indexOf('\\p1}')).matchAll(/(-?\d+) (-?\d+)/g)].map((m) => Number(m[1]))
    const lineLeft = 960 - textWidthPx('Hey everyone,', 72) / 2
    expect(x + Math.max(...xs)).toBeCloseTo(lineLeft + textWidthPx('Hey everyone', 72), -1)
    expect(x + Math.max(...xs)).toBeLessThan(lineLeft + textWidthPx('Hey everyone,', 72) - 10)
  })

  it('puts the underline below the font\'s descender line (so y and p never touch it), 6% of the font size thick', () => {
    const words = [{ text: 'everyone', start: 0, end: 1 }]
    const ass = buildAss([{ text: 'everyone', start: 0, end: 1, words }], HD)

    const bar = ass.split('\n').find((row) => row.includes('\\1c&HEAA6B9&')) ?? ''
    const [, y = 0] = /\\pos\((-?\d+),(-?\d+)\)/.exec(bar)?.slice(1).map(Number) ?? []
    const ys = [...bar.slice(bar.indexOf('\\p1}')).matchAll(/(-?\d+) (-?\d+)/g)].map((m) => Number(m[2]))
    const baseline = 896 + (0.95 - 1.24 / 2) * 72 // text middle is the line box's middle; baseline sits 0.95 em below the box top
    expect(y).toBeGreaterThanOrEqual(baseline + 0.29 * 72) // the font's descent
    expect((Math.max(...ys) - Math.min(...ys)) / 72).toBeCloseTo(0.06, 2)
  })

  it('draws the underline in the brand lavender edge #B9A6EA, visible on the cream pill (contrast 1.7:1 or better)', () => {
    const words = [{ text: 'everyone', start: 0, end: 1 }]
    const ass = buildAss([{ text: 'everyone', start: 0, end: 1, words }], HD)

    expect(ass.split('\n').filter((row) => row.includes('\\1c&HEAA6B9&'))).toHaveLength(1)
    const luminance = (hex: string): number => {
      const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    expect((luminance(CAPTION_COLOURS.pill) + 0.05) / (luminance(CAPTION_COLOURS.underline) + 0.05)).toBeGreaterThanOrEqual(1.7)
  })

  it('shows braces and backslashes in a word as text, never as ASS tags', () => {
    const words = [{ text: '{\\b1}x', start: 0, end: 1 }]
    const ass = buildAss([{ text: '{\\b1}x', start: 0, end: 1, words }], HD)

    const texts = ass.split('\n').filter((row) => row.startsWith('Dialogue: 1,'))
    expect(texts.length).toBeGreaterThan(0)
    for (const row of texts) {
      const shown = row.slice(row.indexOf('}') + 1) // after the our own leading \\an5\\pos override block
      expect(shown).not.toMatch(/\{[^}]*\\b1/) // no tag block made from the word
      expect(shown).not.toMatch(/(?<!\\)\\b1/) // the backslash is escaped
      expect(shown).toContain('\\{\\\u2060b1\\}x') // \{ then a backslash held apart from the b by a word joiner, then \}
    }
  })

  it('uses the Shorts layout on a 9:16 frame: 96 px text at 55% of the height, centred between x 110 and 830', () => {
    const ass = buildAss([line('Hi there', 0, 1)], { width: 1080, height: 1920 })

    const style = ass.split('\n').find((row) => row.startsWith('Style: Caption,')) ?? ''
    expect(style.split(',')[2]).toBe('119') // 96 px em x 1.24
    const text = ass.split('\n').find((row) => row.startsWith('Dialogue: 1,')) ?? ''
    expect(text).toContain('\\pos(470,1056)') // middle of 110..830, 55% of 1920
  })

  it('wraps a long Shorts line at a word boundary into two stacked pills, each inside x 110 to 830, at 80% size or more', () => {
    const words = ['Prompt', 'to', 'Product,', 'AI'].map((text, i) => ({ text, start: i * 0.3, end: i * 0.3 + 0.3 }))
    const ass = buildAss([{ text: 'Prompt to Product, AI', start: 0, end: 1.2, words }], { width: 1080, height: 1920 })

    const rows = ass.split('\n')
    const pills = rows.filter((r) => r.startsWith('Dialogue: 0,') && r.includes('\\1c&HE1F0F7&'))
    expect(pills).toHaveLength(2)
    const tops = pills.map((r) => Number(/\\pos\(-?\d+,(-?\d+)\)/.exec(r)?.[1]))
    expect(tops[1]).toBeGreaterThan(tops[0] ?? Infinity) // stacked, not side by side
    const shown = rows.filter((r) => r.startsWith('Dialogue: 1,') && r.startsWith('Dialogue: 1,0:00:00.00')).map((r) => r.slice(r.indexOf('}') + 1))
    expect(shown.join(' ').replace(/\{[^}]*\}/g, '')).toBe('Prompt to Product, AI')
    for (const pill of pills) {
      const [x = 0] = /\\pos\((-?\d+),/.exec(pill)?.slice(1).map(Number) ?? []
      const xs = [...pill.slice(pill.indexOf('\\p1}')).matchAll(/(-?\d+) (-?\d+)/g)].map((m) => Number(m[1]))
      expect(x + Math.min(...xs)).toBeGreaterThanOrEqual(110)
      expect(x + Math.max(...xs)).toBeLessThanOrEqual(830)
    }
    const sizes = rows.filter((r) => r.startsWith('Style: ')).map((r) => Number(r.split(',')[2]) / LINE_BOX_EM)
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(0.8 * 96 - 1)
  })

  it('shrinks one word too long for the Shorts band, since it cannot wrap, to stay inside x 110 to 830', () => {
    const spot = placed(buildAss([line('Supercalifragilistic', 0, 1)], { width: 1080, height: 1920 }))

    expect(spot.pillLeft).toBeGreaterThanOrEqual(110)
    expect(spot.pillRight).toBeLessThanOrEqual(830)
    expect(spot.textLeft).toBeGreaterThanOrEqual(110)
    expect(spot.textRight).toBeLessThanOrEqual(830)
  })

  it('scales the landscape layout by height on 720p: 48 px at 83% of the height, margins 5% of the width', () => {
    const ass = buildAss([line('Hi there', 0, 1), line('W'.repeat(30), 2, 3)], { width: 1280, height: 720 })

    const style = ass.split('\n').find((row) => row.startsWith('Style: Caption,')) ?? ''
    expect(style.split(',')[2]).toBe('60') // 48 px em x 1.24, rounded
    const texts = ass.split('\n').filter((row) => row.startsWith('Dialogue: 1,'))
    expect(texts[0]).toContain('\\pos(640,598)') // 83% of 720
    const long = placed(ass.replace(/^Dialogue: [01],0:00:00.*$/gm, '')) // the second line only
    expect(long.pillLeft).toBeGreaterThanOrEqual(64) // 5% of 1280
    expect(long.pillRight).toBeLessThanOrEqual(1216)
  })

  it.each([
    ['4K landscape', { width: 3840, height: 2160 }, '179', '1793', 192],
    ['720p Shorts', { width: 720, height: 1280 }, '79', '704', 73],
  ])('scales by height on %s', (_name, size, fontSize, y, left) => {
    const ass = buildAss([line('Hi there', 0, 1)], size)

    const style = ass.split('\n').find((row) => row.startsWith('Style: Caption,')) ?? ''
    expect(style.split(',')[2]).toBe(fontSize)
    expect(ass).toContain(`,${y})}Hi there`)
    expect(placed(ass).pillLeft).toBeGreaterThanOrEqual(left)
  })

  it('puts a 4:5 frame (1080x1350) in a centred band with 5% side margins, not the Shorts band', () => {
    const spot = placed(buildAss([line('Supercalifragilistic', 0, 1)], { width: 1080, height: 1350 }))

    expect(spot.pillLeft).toBeGreaterThanOrEqual(54) // 5% of 1080
    expect(spot.pillRight).toBeLessThanOrEqual(1026)
    expect((spot.pillLeft + spot.pillRight) / 2).toBeCloseTo(540, -1) // centred on the frame
  })

  it('scales the Shorts band by the width: 1000x1800 (9:16 within 5%) keeps pills inside x 102 to 769', () => {
    const spot = placed(buildAss([line('Supercalifragilistic', 0, 1)], { width: 1000, height: 1800 }))

    expect(spot.pillLeft).toBeGreaterThanOrEqual(102) // 110/1080 of 1000
    expect(spot.pillRight).toBeLessThanOrEqual(769) // 830/1080 of 1000
    expect((spot.pillLeft + spot.pillRight) / 2).toBeCloseTo(435, -1)
  })

  it('keeps pills inside x 110 to 830, centred at 470, on 1080x1920', () => {
    const spot = placed(buildAss([line('Supercalifragilistic', 0, 1)], { width: 1080, height: 1920 }))

    expect(spot.pillLeft).toBeGreaterThanOrEqual(110)
    expect(spot.pillRight).toBeLessThanOrEqual(830)
    expect((spot.pillLeft + spot.pillRight) / 2).toBeCloseTo(470, -1)
  })

  it('never wraps on a landscape frame: a line too long for the band shrinks into one pill', () => {
    const ass = buildAss([line('Supercalifragilistic expialidocious and then some more words here', 0, 1)], HD)

    const rows = ass.split('\n')
    expect(rows.filter((r) => r.startsWith('Dialogue: 0,'))).toHaveLength(1)
    const spot = placed(ass)
    expect(spot.pillLeft).toBeGreaterThanOrEqual(96)
    expect(spot.pillRight).toBeLessThanOrEqual(1824)
  })

  it('shrinks, and does not wrap, a Shorts line that fits at about 81% of the size', () => {
    const ass = buildAss([shortsLineNeeding(0.81)], SHORTS)

    expect(pillRows(ass)).toHaveLength(1)
  })

  it('wraps into two stacked pills a Shorts line that would fit only at about 79% of the size', () => {
    const ass = buildAss([shortsLineNeeding(0.79)], SHORTS)

    expect(pillRows(ass)).toHaveLength(2)
  })

  it('keeps one size (96) for lines that fit and a few shared steps for lines that miss, not a size per line', () => {
    const at = (l: CaptionLine, start: number): CaptionLine => ({ ...l, start, end: start + 1, words: [] })
    const ass = buildAss([at(line('Hi there', 0, 1), 0), at(shortsLineNeeding(0.95), 2), at(shortsLineNeeding(0.93), 4), at(shortsLineNeeding(0.85), 6), at(shortsLineNeeding(0.81), 8)], SHORTS)

    const styles = ass.split('\n').filter((r) => r.startsWith('Dialogue: 1,')).map((r) => r.split(',')[3])
    expect(styles[0]).toBe('Caption')
    expect(styles[1]).toBe(styles[2])
    expect(styles[3]).toBe(styles[4])
    expect(new Set(styles).size).toBe(3)
  })
})
