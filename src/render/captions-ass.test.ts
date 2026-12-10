import { describe, expect, it } from 'vitest'
import type { CaptionLine } from '../domain/caption-lines.ts'
import { buildAss } from './captions-ass.ts'

const line = (text: string, start: number, end: number): CaptionLine => ({ text, start, end, words: [] })
const HD = { width: 1920, height: 1080 }

describe('buildAss', () => {
  it('sets the canvas to the video size and styles the text Atkinson Hyperlegible Bold 72 px in ink, centred', () => {
    const ass = buildAss([line('Hey everyone,', 0.5, 1.25)], HD)

    expect(ass).toContain('PlayResX: 1920')
    expect(ass).toContain('PlayResY: 1080')
    const style = ass.split('\n').find((row) => row.startsWith('Style: Caption,'))
    const fields = (style ?? '').replace('Style: ', '').split(',')
    expect(fields[1]).toBe('Atkinson Hyperlegible')
    expect(fields[2]).toBe('72')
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
})
