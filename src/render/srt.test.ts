import { describe, expect, it } from 'vitest'
import type { CaptionLine } from '../domain/caption-lines.ts'
import { toSrt } from './srt.ts'

const line = (text: string, start: number, end: number): CaptionLine => ({ text, start, end, words: [] })

describe('toSrt', () => {
  it('numbers the lines from 1 and writes times as HH:MM:SS,mmm', () => {
    const srt = toSrt([line('Hey everyone,', 0.5, 1.25), line('welcome back', 3725.0049, 3726)])

    expect(srt).toBe('1\n00:00:00,500 --> 00:00:01,250\nHey everyone,\n\n2\n01:02:05,005 --> 01:02:06,000\nwelcome back\n\n')
  })
})
