/** A video frame as red, green, blue bytes, row by row (3 bytes a pixel). */
export interface RgbFrame { readonly width: number; readonly height: number; readonly pixels: Uint8Array }

/** A colour, 0 to 255 a channel. */
export interface Rgb { readonly r: number; readonly g: number; readonly b: number }

/** A caption seen in one frame: its box (one pill, or two stacked) and what is written in it. Pixels of that frame. */
export interface FrameCaption {
  readonly top: number
  readonly bottom: number
  readonly left: number
  readonly right: number
  readonly box: Rgb
  readonly text: Rgb
  /** From the top of the tallest letters to the line they sit on. */
  readonly capPx: number
  readonly words: number
  /** Lines of text in the caption (a box holding two lines, or two stacked boxes, is 2). */
  readonly lines: number
}

/** Pixels this close (largest channel difference) to a box's first pixel are the box's colour: flat, with a little room for video compression. */
const FLAT = 24

/** A box is a caption only when its middle is this close to the middle of the frame, as a share of the width (a timestamp in a corner is not). */
const CENTRED = 0.1

/** Text and box must differ in brightness (0 to 255) by at least this. */
const CONTRAST = 60

const at = ({ pixels }: RgbFrame, i: number): Rgb => ({ r: pixels[3 * i] ?? 0, g: pixels[3 * i + 1] ?? 0, b: pixels[3 * i + 2] ?? 0 })
const near = (a: Rgb, b: Rgb, tolerance: number): boolean => Math.abs(a.r - b.r) <= tolerance && Math.abs(a.g - b.g) <= tolerance && Math.abs(a.b - b.b) <= tolerance
/** The tallest letters of the caption font stand this high, in em (measured from our own renders: 25 px for a 36 px em). */
export const CAP_EM = 0.7

/** A gap between letters this wide, in em, is a space between words. */
const WORD_GAP_EM = 0.22

/** Brightness, 0 to 255 (BT.601 weights). */
export const brightness = ({ r, g, b }: Rgb): number => 0.299 * r + 0.587 * g + 0.114 * b

interface Region { readonly pixels: readonly number[]; readonly left: number; readonly right: number; readonly top: number; readonly bottom: number }

/** The pixels joined to `start` (4 neighbours) for which `inside` holds, marking them in `seen`. */
function flood(width: number, height: number, start: number, inside: (i: number) => boolean, seen: Uint8Array, bounds = { left: 0, top: 0, right: width - 1, bottom: height - 1 }): Region {
  const pixels: number[] = []
  const stack = [start]
  seen[start] = 1
  let left = width; let right = -1; let top = height; let bottom = -1
  while (stack.length > 0) {
    const i = stack.pop() ?? 0
    pixels.push(i)
    const x = i % width; const y = (i - x) / width
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
    if (x > bounds.left && seen[i - 1] === 0 && inside(i - 1)) { seen[i - 1] = 1; stack.push(i - 1) }
    if (x < bounds.right && seen[i + 1] === 0 && inside(i + 1)) { seen[i + 1] = 1; stack.push(i + 1) }
    if (y > bounds.top && seen[i - width] === 0 && inside(i - width)) { seen[i - width] = 1; stack.push(i - width) }
    if (y < bounds.bottom && seen[i + width] === 0 && inside(i + width)) { seen[i + width] = 1; stack.push(i + width) }
  }
  return { pixels, left, right, top, bottom }
}

const mean = (frame: RgbFrame, pixels: readonly number[]): Rgb => {
  let r = 0; let g = 0; let b = 0
  for (const i of pixels) { const p = at(frame, i); r += p.r; g += p.g; b += p.b }
  const n = Math.max(1, pixels.length)
  return { r: r / n, g: g / n, b: b / n }
}

/** The most common colour among `pixels` (to 16 levels a channel), averaged over the pixels of that shade: the solid core of the letters, not their soft edges. */
function commonColour(frame: RgbFrame, pixels: readonly number[]): Rgb {
  const key = (p: Rgb): number => ((p.r >> 4) << 8) | ((p.g >> 4) << 4) | (p.b >> 4)
  const counts = new Map<number, number>()
  for (const i of pixels) { const k = key(at(frame, i)); counts.set(k, (counts.get(k) ?? 0) + 1) }
  const best = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0])[0]
  return mean(frame, pixels.filter((i) => key(at(frame, i)) === best))
}

/** Whether a region's outline could be a caption box: wider than tall, not the whole width, a band's height, near the middle across. */
function boxShaped(region: Region, width: number, height: number): boolean {
  const boxWidth = region.right - region.left + 1
  const boxHeight = region.bottom - region.top + 1
  return boxWidth >= boxHeight && boxWidth <= 0.96 * width && boxHeight <= 0.25 * height && boxHeight >= 0.02 * height
    && Math.abs((region.left + region.right) / 2 - width / 2) <= CENTRED * width
}

/** One flat box with letters inside it, or undefined when `region` is not one. */
function readBox(frame: RgbFrame, region: Region, colour: Rgb, inRegion: Uint8Array): FrameCaption | undefined {
  const { width } = frame
  const boxWidth = region.right - region.left + 1
  const boxHeight = region.bottom - region.top + 1
  // what is inside the box's outline but not the box: letters (closed in by the box) and the corners outside a rounded box (open to the edge)
  const seen = new Uint8Array(width * frame.height)
  const bounds = { left: region.left, top: region.top, right: region.right, bottom: region.bottom }
  const glyphs: Region[] = []
  let open = 0
  for (let y = region.top; y <= region.bottom; y++) {
    for (let x = region.left; x <= region.right; x++) {
      const i = y * width + x
      if (inRegion[i] === 1 || seen[i] === 1) continue
      const hole = flood(width, frame.height, i, (j) => inRegion[j] !== 1, seen, bounds)
      const touches = hole.left === region.left || hole.right === region.right || hole.top === region.top || hole.bottom === region.bottom
      if (touches) open += hole.pixels.length
      else glyphs.push(hole)
    }
  }
  const area = boxWidth * boxHeight
  const inked = glyphs.reduce((sum, glyph) => sum + glyph.pixels.length, 0)
  if (glyphs.length === 0 || open > 0.2 * area || inked < 0.03 * area || inked > 0.6 * area) return undefined
  // letters: the glyphs at least 40% as tall as the tallest, and not a thin bar (an underline)
  const tallest = Math.max(...glyphs.map((glyph) => glyph.bottom - glyph.top + 1))
  const isBar = (glyph: Region): boolean => glyph.right - glyph.left + 1 >= 5 * (glyph.bottom - glyph.top + 1)
  const letters = glyphs.filter((glyph) => glyph.bottom - glyph.top + 1 >= 0.4 * tallest && !isBar(glyph))
  if (letters.length === 0) return undefined
  // the text colour, from the letters not over a bar: a bar marks the word being spoken, which has its own colour
  const bars = glyphs.filter(isBar)
  const unmarked = letters.filter((letter) => !bars.some((bar) => letter.left <= bar.right && letter.right >= bar.left))
  const text = commonColour(frame, (unmarked.length > 0 ? unmarked : letters).flatMap((glyph) => glyph.pixels).filter((i) => !near(at(frame, i), colour, FLAT)))
  if (Math.abs(brightness(text) - brightness(colour)) < CONTRAST) return undefined
  const lines = splitLines(letters)
  const capPx = Math.max(...lines.map((line) => lineCapPx(line, width)))
  const gap = (WORD_GAP_EM * capPx) / CAP_EM
  const words = lines.reduce((sum, line) => sum + countWords(line, width, region.left, boxWidth, gap), 0)
  return { top: region.top, bottom: region.bottom, left: region.left, right: region.right, box: colour, text, capPx, words, lines: lines.length }
}

/** The letters in lines of text: a line ends where a row holds no letter pixel. Top line first. */
function splitLines(letters: readonly Region[]): Region[][] {
  const lines: Region[][] = []
  let bottom = -1
  for (const letter of [...letters].sort((a, b) => a.top - b.top)) {
    const line = lines[lines.length - 1]
    if (line !== undefined && letter.top <= bottom) { line.push(letter); bottom = Math.max(bottom, letter.bottom) } else { lines.push([letter]); bottom = letter.bottom }
  }
  return lines
}

/** How tall a line's letters stand: from the top of the tallest to the row most of them sit on. */
function lineCapPx(line: readonly Region[], width: number): number {
  const top = Math.min(...line.map((glyph) => glyph.top))
  const bottom = Math.max(...line.map((glyph) => glyph.bottom))
  const rows = new Array<number>(bottom - top + 1).fill(0)
  for (const glyph of line) for (const i of glyph.pixels) { const y = Math.floor(i / width) - top; rows[y] = (rows[y] ?? 0) + 1 }
  const peak = Math.max(...rows)
  let baseline = bottom
  while (baseline > top && (rows[baseline - top] ?? 0) < 0.3 * peak) baseline--
  return baseline - top + 1
}

/** The words in a line: runs of columns with letters, split where the gap is a space wide (specks of noise and dots are not letters). */
function countWords(line: readonly Region[], width: number, left: number, boxWidth: number, gap: number): number {
  const columns = new Uint8Array(boxWidth)
  for (const glyph of line) for (const i of glyph.pixels) columns[(i % width) - left] = 1
  let words = 0; let empty = Infinity
  for (const inked of columns) {
    if (inked === 1) { if (empty >= gap) words++; empty = 0 } else empty++
  }
  return words
}

/**
 * The caption in one frame: a flat box near the middle of the frame's width with letters of another colour inside it (two stacked boxes of one colour
 * are one wrapped caption); undefined when there is none. Captions without a box are not read. Pure.
 */
export function readCaption(frame: RgbFrame): FrameCaption | undefined {
  const { width, height } = frame
  const seen = new Uint8Array(width * height)
  const boxes: FrameCaption[] = []
  const minArea = 0.002 * width * height
  for (let i = 0; i < width * height; i++) {
    if (seen[i] === 1) continue
    const { pixels } = frame
    const r = pixels[3 * i] ?? 0; const g = pixels[3 * i + 1] ?? 0; const b = pixels[3 * i + 2] ?? 0
    const sameColour = (j: number): boolean => Math.abs((pixels[3 * j] ?? 0) - r) <= FLAT && Math.abs((pixels[3 * j + 1] ?? 0) - g) <= FLAT && Math.abs((pixels[3 * j + 2] ?? 0) - b) <= FLAT
    const region = flood(width, height, i, sameColour, seen)
    if (region.pixels.length < minArea || !boxShaped(region, width, height)) continue
    const inRegion = new Uint8Array(width * height)
    for (const j of region.pixels) inRegion[j] = 1
    const box = readBox(frame, region, mean(frame, region.pixels), inRegion)
    if (box !== undefined) boxes.push(box)
  }
  const area = (box: FrameCaption): number => (box.right - box.left) * (box.bottom - box.top)
  const biggest = boxes.reduce<FrameCaption | undefined>((best, box) => (best === undefined || area(box) > area(best) ? box : best), undefined)
  if (biggest === undefined) return undefined
  // a wrapped caption: another box of the same colour just above or below
  const boxHeight = biggest.bottom - biggest.top + 1
  const partner = boxes.find((box) => box !== biggest && near(box.box, biggest.box, FLAT)
    && (Math.abs(box.top - biggest.bottom) <= boxHeight / 2 || Math.abs(biggest.top - box.bottom) <= boxHeight / 2))
  if (partner === undefined) return biggest
  return {
    ...biggest,
    top: Math.min(biggest.top, partner.top), bottom: Math.max(biggest.bottom, partner.bottom),
    left: Math.min(biggest.left, partner.left), right: Math.max(biggest.right, partner.right),
    words: biggest.words + partner.words, lines: biggest.lines + partner.lines,
  }
}

/** Captions show in at least this share of the sampled frames. */
const SHOWING = 0.25

/** A caption's middle stays within this share of the height of where most of them sit. */
const STEADY = 0.04

/** A reading is confident when at least this share of the frames with a box have it in the caption band. */
const CONFIDENT_BAND = 0.75

/** ... and when the big letters (one frame in ten bigger) are at most this many times the small ones (one in ten smaller); our own renders step down to 80%, 1.25 times. */
const EVEN_SIZE = 1.4

/** The caption look of one video, as shares of its frame so any size compares. */
export interface CaptionsSeen {
  /** Which caption layout it is: portrait frames are Shorts. */
  readonly layout: 'landscape' | 'shorts'
  /** Where the middle of the caption sits, as a share of the height from the top. */
  readonly centerY: number
  /** The text size (the font's em), as a share of the height. */
  readonly size: number
  readonly box: Rgb
  readonly text: Rgb
  /** The most words shown at once (often enough to be the rule, not a slip). */
  readonly wordsPerLine: number
  /** What looks odd in this video's reading, so the report can mark it unsure; absent when nothing does. */
  readonly doubts?: readonly CaptionDoubt[]
}

/**
 * Why one video's caption reading may be wrong: most captions are two lines (the editor shows one, so size and words may not carry over);
 * the caption sits above the middle of the screen; the box often sits away from its band; the letters' size varies a lot.
 */
export type CaptionDoubt = 'two lines' | 'unusual position' | 'unsteady band' | 'uneven size'

/** What one video's sampled frames show: captions, titles (boxed text that stays on screen too long to be captions), or neither. */
export type CaptionReading = { readonly kind: 'captions'; readonly captions: CaptionsSeen } | { readonly kind: 'titles' } | { readonly kind: 'none' }

/** The time between sampled frames when none is given: two a second. */
export const SAMPLE_SECONDS = 0.5

/** The captions of one video from what each sampled frame showed (undefined: no caption), sampled two a second; undefined when it shows none. Pure. */
export function captionsSeen(frames: readonly (FrameCaption | undefined)[], size: { readonly width: number; readonly height: number }): CaptionsSeen | undefined {
  const reading = readCaptions(frames, size)
  return reading.kind === 'captions' ? reading.captions : undefined
}

/** Captions change every 1 to 3 s: boxed text whose typical stay on screen is longer is a title. */
const LONGEST_CAPTION = 3

/** The sampled frames, `secondsApart` apart, read as captions, titles or neither. Pure. */
export function readCaptions(frames: readonly (FrameCaption | undefined)[], size: { readonly width: number; readonly height: number }, secondsApart: number = SAMPLE_SECONDS): CaptionReading {
  const middle = (caption: FrameCaption): number => (caption.top + caption.bottom) / 2 / size.height
  const any = frames.filter((frame): frame is FrameCaption => frame !== undefined)
  // a steady band: the boxes near the middle height of all of them
  const band = median(any.map(middle))
  const inBand = (frame: FrameCaption | undefined): frame is FrameCaption => frame !== undefined && Math.abs(middle(frame) - band) <= STEADY
  const found = any.filter(inBand)
  if (found.length < Math.max(2, SHOWING * frames.length)) return { kind: 'none' }
  // captions change as the words go by, so the box changes width; a sign or logo stays the same
  const widthStep = (caption: FrameCaption): number => Math.round((caption.right - caption.left) / (0.01 * size.width))
  if (new Set(found.map(widthStep)).size < 2) return { kind: 'none' }
  // how long each caption stays: a run of samples in the band with the same width and words
  const same = (a: FrameCaption, b: FrameCaption): boolean => widthStep(a) === widthStep(b) && a.words === b.words
  const stays: number[] = []
  frames.forEach((frame, i) => {
    if (!inBand(frame)) return
    const before = frames[i - 1]
    if (inBand(before) && same(before, frame)) stays[stays.length - 1] = (stays[stays.length - 1] ?? 0) + secondsApart
    else stays.push(secondsApart)
  })
  if (median(stays) > LONGEST_CAPTION) return { kind: 'titles' }
  const channel = (colours: readonly Rgb[]): Rgb => ({ r: median(colours.map((c) => c.r)), g: median(colours.map((c) => c.g)), b: median(colours.map((c) => c.b)) })
  // the text colour most frames agree on: a frame showing mostly the spoken word's colour is outvoted
  const agreeing = (colour: Rgb): Rgb[] => found.map((caption) => caption.text).filter((text) => near(text, colour, FLAT))
  const text = found.map((caption) => agreeing(caption.text)).reduce((best, group) => (group.length > best.length ? group : best), [])
  const counts = found.map((caption) => caption.words)
  const centerY = median(found.map(middle))
  const capPx = median(found.map((caption) => caption.capPx))
  const doubts: CaptionDoubt[] = [
    ...(found.filter((caption) => caption.lines >= 2).length > found.length / 2 ? ['two lines' as const] : []),
    // the whole frame is searched, but captions belong in the lower half: one higher up may be something else
    ...(centerY < 0.5 ? ['unusual position' as const] : []),
    ...(found.length < CONFIDENT_BAND * any.length ? ['unsteady band' as const] : []),
    ...(sizeSpread(found.map((caption) => caption.capPx)) > EVEN_SIZE ? ['uneven size' as const] : []),
  ]
  return { kind: 'captions', captions: {
    layout: size.height > size.width ? 'shorts' : 'landscape',
    centerY,
    size: capPx / CAP_EM / size.height,
    box: channel(found.map((caption) => caption.box)),
    text: channel(text),
    // the most words seen in at least one frame in ten
    wordsPerLine: Math.max(...counts.filter((count) => counts.filter((other) => other >= count).length >= 0.1 * counts.length)),
    ...(doubts.length === 0 ? {} : { doubts }),
  } }
}

/** How many times the big values (one in ten bigger) are the small ones (one in ten smaller). */
function sizeSpread(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const small = sorted[Math.floor(0.1 * sorted.length)] ?? 1
  const big = sorted[Math.ceil(0.9 * sorted.length) - 1] ?? 1
  return big / Math.max(1, small)
}

/** The middle value (the mean of the two middle ones for an even count); 0 for none. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
}
