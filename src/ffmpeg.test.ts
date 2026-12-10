import { describe, expect, it } from 'vitest'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { createFfmpeg, parseProbe } from './ffmpeg.ts'
import { planRender } from './planner/plan-render.ts'
import { makeTempDir } from './testing/make-clip.ts'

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

describe('render command lines', () => {
  it('stay small however many parts there are (600 parts, longest command under 8,000 characters)', async () => {
    const dir = makeTempDir('render-commands-')
    try {
      const parts = Array.from({ length: 600 }, (_, i) => ({ start: i * 2, end: i * 2 + 1.5 }))
      const commands: string[] = []
      let listedParts = 0
      const ffmpeg = createFfmpeg(() => ({ stdout: '48000\n', stderr: '' }), async (tool, args) => {
        commands.push([tool, ...args].join(' '))
        const list = args[args.indexOf('-i') + 1]
        if (args.includes('concat') && list !== undefined) listedParts = readFileSync(list, 'utf8').trim().split('\n').length
      })

      await ffmpeg.render('talk.mp4', planRender(parts, { fps: 25 }), join(dir, 'talk.cut.mp4'))

      expect(listedParts).toBe(600)
      expect(Math.max(...commands.map((command) => command.length))).toBeLessThan(8000)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
