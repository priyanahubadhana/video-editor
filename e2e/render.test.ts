import { readFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseCutList } from '../src/domain/cut-list.ts'
import { addDecoyAudioTrack, makeClip, probeAudioChannels, probeStreamSeconds } from '../src/testing/make-clip.ts'
import { makeKilledRenderBin } from '../src/testing/fake-ffmpeg.ts'
import { cut, cutWithEnv, useTempDirs } from '../src/testing/run-cli.ts'

describe('rendering (end to end)', () => {
  const tempDir = useTempDirs('render-e2e-')

  it('with 11 parts, video and audio are each within one frame of the planned length', () => {
    const dir = tempDir()
    const pieces = Array.from({ length: 10 }, () => [
      { kind: 'tone' as const, seconds: 0.7 }, { kind: 'silence' as const, seconds: 1 },
    ]).flat().concat({ kind: 'tone' as const, seconds: 0.7 })
    const clip = makeClip(dir, 'many.mp4', pieces)

    const result = cut(dir, clip)

    expect(result.status, result.stderr).toBe(0)
    const list = parseCutList(readFileSync(join(dir, 'out/many.cut.json'), 'utf8'))
    const output = join(dir, 'out/many.cut.mp4')
    expect(list.parts).toHaveLength(11)
    expect(Math.abs(probeStreamSeconds(output, 'v') - list.outputSeconds)).toBeLessThan(1 / 25)
    expect(Math.abs(probeStreamSeconds(output, 'a') - list.outputSeconds)).toBeLessThan(1 / 25)
  })

  it.skipIf(process.platform === 'win32')('an ffmpeg killed by a signal is reported by the signal name, not "exit null"', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', [{ kind: 'tone', seconds: 1 }, { kind: 'silence', seconds: 2 }, { kind: 'tone', seconds: 1 }])
    const bin = makeKilledRenderBin(dir)

    const result = cutWithEnv(dir, clip, { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH ?? ''}` })

    expect(result.status).toBe(2)
    expect(result.stderr).toContain('SIGKILL')
    expect(result.stderr).not.toContain('exit null')
  })

  it('pauses are found on the first audio track, and that same track is what gets rendered', () => {
    const dir = tempDir()
    const pieces = [{ kind: 'tone', seconds: 1 }, { kind: 'silence', seconds: 2 }, { kind: 'tone', seconds: 1 }] as const
    const clip = addDecoyAudioTrack(dir, makeClip(dir, 'talk.mp4', pieces), 'two-tracks.mp4', 4)

    const result = cut(dir, clip)

    expect(result.status, result.stderr).toBe(0)
    const list = parseCutList(readFileSync(join(dir, 'out/two-tracks.cut.json'), 'utf8'))
    expect(list.parts).toHaveLength(2)
    expect(probeAudioChannels(join(dir, 'out/two-tracks.cut.mp4'))).toBe(1)
  })
})
