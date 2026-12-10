import { describe, expect, it } from 'vitest'
import { readCaption } from './caption-frames.ts'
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
})
