import { describe, expect, it } from 'vitest'
import { parseProbe } from './ffmpeg.ts'

describe('parseProbe', () => {
  it('takes the length from the video stream, not the container', () => {
    const out = JSON.stringify({
      streams: [{ r_frame_rate: '25/1', duration: '6.000000' }], format: { duration: '6.5' },
    })
    expect(parseProbe(out, 'a.mp4')).toEqual({ seconds: 6, fps: 25 })
  })

  it('falls back to the container length when the video stream has none', () => {
    const out = JSON.stringify({ streams: [{ r_frame_rate: '30000/1001' }], format: { duration: '4.5' } })
    const info = parseProbe(out, 'a.mp4')
    expect(info.seconds).toBe(4.5)
    expect(info.fps).toBeCloseTo(29.97, 2)
  })

  it('fails with a clear error when there is no video stream', () => {
    const out = JSON.stringify({ streams: [], format: { duration: '4.5' } })
    expect(() => parseProbe(out, 'song.mp3')).toThrow(/song\.mp3.*no video stream/)
  })

  it('fails with a clear error when ffprobe output is not what we expect', () => {
    expect(() => parseProbe('{"format":{}}', 'a.mp4')).toThrow(/a\.mp4/)
    expect(() => parseProbe('not json', 'a.mp4')).toThrow(/a\.mp4/)
  })
})
