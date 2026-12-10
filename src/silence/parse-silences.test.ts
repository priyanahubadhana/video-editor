import { describe, expect, it } from 'vitest'
import { parseSilences } from './parse-silences.ts'

const stderr = `
[silencedetect @ 0x5581] silence_start: 1.0000208
[silencedetect @ 0x5581] silence_end: 3.00002 | silence_duration: 2.00000
size=N/A time=00:00:04.00 bitrate=N/A speed= 300x
`

describe('parseSilences', () => {
  it('reads closed silences from ffmpeg silencedetect output', () => {
    expect(parseSilences(stderr, 4)).toEqual([{ start: 1.0000208, end: 3.00002 }])
  })

  it('runs a trailing silence with no end to the clip end', () => {
    const trailing = '[silencedetect @ 0x1] silence_start: 3.5\n'
    expect(parseSilences(trailing, 6)).toEqual([{ start: 3.5, end: 6 }])
  })
})
