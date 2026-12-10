import { describe, expect, it } from 'vitest'
import { captionsSeen, readCaption, readCaptions, type FrameCaption } from './caption-frames.ts'
import { captionFrame, CREAM, INK } from '../testing/caption-frames.ts'

describe('readCaption', () => {
  it('reads a centred box with letters in it: where it sits, the box colour and the text colour', () => {
    const caption = readCaption(captionFrame({ centreY: 0.83, box: CREAM, text: INK }))

    expect(caption === undefined ? undefined : { middle: (caption.top + caption.bottom) / 2 / 540, box: caption.box, text: caption.text })
      .toEqual({ middle: expect.closeTo(0.83, 2) as number, box: CREAM, text: INK })
  })
  it('reads how tall the letters stand, from their top to the line they sit on', () => {
    expect(readCaption(captionFrame({ capPx: 25 }))?.capPx).toBe(25)
    expect(readCaption(captionFrame({ capPx: 40 }))?.capPx).toBe(40)
  })
  it('counts the words in the box by the wide gaps between them', () => {
    expect([1, 3, 5].map((words) => readCaption(captionFrame({ words }))?.words)).toEqual([1, 3, 5])
  })
  it('does not count a speck inside the box edge (video noise) as a word', () => {
    const frame = captionFrame({ words: 3 })
    // a 2 x 2 speck of another colour just inside the box's right edge, in the middle row (the text ends at x 583; the box at 594)
    for (const [x, y] of [[592, 447], [593, 447], [592, 448], [593, 448]] as const) frame.pixels.set([90, 90, 200], 3 * (y * frame.width + x))

    expect(readCaption(frame)?.words).toBe(3)
  })

  it('leaves the spoken word (the one with a bar under it) out of the text colour, even when it is the bigger word', () => {
    const caption = readCaption(captionFrame({ words: 2, letters: 2, spoken: { word: 1, letters: 6, colour: { r: 58, g: 53, b: 102 } } }))

    expect(caption?.text).toEqual(INK)
  })

  it.each([
    ['a plain frame', captionFrame({ words: 0 })],
    ['a box in a corner (a timestamp)', captionFrame({ centreX: 0.1, centreY: 0.05 })],
    ['a box with nothing written in it', captionFrame({ text: CREAM })],
    ['letters too close to the box colour to read', captionFrame({ text: { r: 215, g: 205, b: 190 } })],
  ])('finds no caption in %s', (_what, frame) => {
    expect(readCaption(frame)).toBeUndefined()
  })
  it('reads two stacked boxes of one colour as one wrapped caption: its middle between them, the words of both', () => {
    const caption = readCaption(captionFrame({ width: 304, height: 540, centreY: 0.55, capPx: 18, words: 2, letters: 2, stacked: true }))

    expect(caption === undefined ? undefined : { middle: (caption.top + caption.bottom) / 2 / 540, words: caption.words, capPx: caption.capPx })
      .toEqual({ middle: expect.closeTo(0.55, 2) as number, words: 4, capPx: 18 })
  })
  it('reads one box holding two lines line by line: the height of one line, the words of both, two lines', () => {
    const caption = readCaption(captionFrame({ width: 304, height: 540, centreY: 0.55, capPx: 18, words: 2, letters: 2, stacked: true, stackGapEm: 0 }))

    expect(caption === undefined ? undefined : { words: caption.words, capPx: caption.capPx, lines: caption.lines }).toEqual({ words: 4, capPx: 18, lines: 2 })
  })
})

/** What readCaption gives for a caption of `words` words, drawn as captionFrame draws it. */
const seen = (drawing: Parameters<typeof captionFrame>[0] = {}): FrameCaption | undefined => readCaption(captionFrame(drawing))

describe('captionsSeen', () => {
  it('reads a steady caption whose words change: where it sits, its size, colours and words at a time', () => {
    const frames = [seen({ words: 3 }), seen({ words: 2 }), undefined, seen({ words: 3 }), seen({ words: 1 })]

    expect(captionsSeen(frames, { width: 960, height: 540 })).toEqual({
      layout: 'landscape', centerY: expect.closeTo(0.83, 2) as number, size: expect.closeTo(25 / 0.7 / 540, 3) as number, box: CREAM, text: INK, wordsPerLine: 3,
    })
  })
  it('sees no captions when a box shows in under a quarter of the frames (a passing sign, not captions)', () => {
    const frames = [seen({ words: 3 }), seen({ words: 2 }), ...Array.from({ length: 7 }, () => undefined)]

    expect(captionsSeen(frames, { width: 960, height: 540 })).toBeUndefined()
  })
  it('sees no captions in a box whose writing never changes (a name sign or logo)', () => {
    const frames = Array.from({ length: 6 }, () => seen({ words: 2 }))

    expect(captionsSeen(frames, { width: 960, height: 540 })).toBeUndefined()
  })
  it('takes the text colour most frames show, not the spoken word\'s colour that fills a few', () => {
    const active = { r: 58, g: 53, b: 102 }
    const frames = [seen({ words: 1, text: active }), seen({ words: 3 }), seen({ words: 2 }), seen({ words: 3 }), seen({ words: 1, text: active })]

    expect(captionsSeen(frames, { width: 960, height: 540 })?.text).toEqual(INK)
  })
  it('calls the captions of a portrait video Shorts captions, sized against its height', () => {
    const portrait = { width: 304, height: 540, centreY: 0.55, capPx: 18, letters: 2 }
    const frames = [seen({ ...portrait, words: 2 }), seen({ ...portrait, words: 1 })]

    expect(captionsSeen(frames, { width: 304, height: 540 })).toMatchObject({ layout: 'shorts', centerY: expect.closeTo(0.55, 2) as number, size: expect.closeTo(18 / 0.7 / 540, 3) as number })
  })
  it('says when most captions are two lines (the editor shows one line, so size and words may not carry over)', () => {
    const twoLines = { width: 304, height: 540, centreY: 0.55, capPx: 18, letters: 2, stacked: true, stackGapEm: 0 }
    const frames = [seen({ ...twoLines, words: 2 }), seen({ ...twoLines, words: 1 }), seen({ ...twoLines, words: 2, letters: 3 })]

    expect(captionsSeen(frames, { width: 304, height: 540 })?.doubts).toEqual(['two lines'])
  })
  it('says when the captions sit above the middle of the screen (an unusual position)', () => {
    const frames = [seen({ words: 3, centreY: 0.09 }), seen({ words: 2, centreY: 0.09 }), seen({ words: 1, centreY: 0.09 })]

    expect(captionsSeen(frames, { width: 960, height: 540 })?.doubts).toEqual(['unusual position'])
  })
  it('doubts a reading where many boxes sit away from the caption band (low confidence)', () => {
    const elsewhere = { centreY: 0.6 }
    const frames = [seen({ words: 3 }), seen({ words: 2, ...elsewhere }), seen({ words: 1 }), seen({ words: 3, ...elsewhere }), seen({ words: 2 }),
      seen({ words: 1, ...elsewhere }), seen({ words: 3 }), seen({ words: 2, ...elsewhere }), seen({ words: 1 }), seen({ words: 2 })]

    expect(captionsSeen(frames, { width: 960, height: 540 })?.doubts).toEqual(['unsteady band'])
  })
  it('doubts a reading whose letters change size a lot from frame to frame (low confidence)', () => {
    const frames = [25, 40, 25, 40, 25, 40].map((capPx, i) => seen({ capPx, words: 1 + (i % 3) }))

    expect(captionsSeen(frames, { width: 960, height: 540 })?.doubts).toEqual(['uneven size'])
  })
})

describe('readCaptions', () => {
  it('calls boxed text that stays on screen 4 s at a time titles, not captions (captions change every 1 to 3 s)', () => {
    // three titles, 8 samples each at 2 a second
    const frames = [1, 2, 3].flatMap((words) => Array.from({ length: 8 }, () => seen({ words, centreY: 0.5 })))

    expect(readCaptions(frames, { width: 960, height: 540 }, 0.5)).toEqual({ kind: 'titles' })
  })
})
