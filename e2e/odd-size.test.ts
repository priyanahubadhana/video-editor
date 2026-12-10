import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeClip } from '../src/testing/make-clip.ts'
import { writeFakeModel, writeFakeTranscriber } from '../src/testing/fake-transcriber.ts'
import { spoken } from '../src/testing/words.ts'
import { caption, cut, runCli, useTempDirs, zoom } from '../src/testing/run-cli.ts'
import { execFileSync } from 'node:child_process'

const pause = [{ kind: 'tone', seconds: 2 }, { kind: 'silence', seconds: 2 }, { kind: 'tone', seconds: 2 }] as const
const ODD_SOURCE = 'testsrc=size=81x45:rate=25'

/** Width and height of the first video stream, read with ffprobe. */
function sizeOf(path: string): string {
  return execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path]).toString().trim()
}

describe('odd-size input (end to end)', () => {
  const tempDir = useTempDirs('odd-size-e2e-')

  it('cut renders a clip with an odd size at the nearest even size and says so once', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', pause, { videoSource: ODD_SOURCE, pixFmt: 'yuv444p' })

    const result = cut(dir, clip)

    expect(result.stderr).not.toContain('failed')
    expect(result.status).toBe(0)
    expect(sizeOf(join(dir, 'out/talk.cut.mp4'))).toBe('80,44')
    expect(result.stdout.split('trimmed 1 px to an even size')).toHaveLength(2)
    expect(readFileSync(join(dir, 'out/talk.cut.json'), 'utf8')).toContain('"parts"')
  })

  it('zoom renders an odd-size video at an even size and says so once', () => {
    const dir = tempDir()
    expect(cut(dir, makeClip(dir, 'talk.mp4', pause)).status).toBe(0)
    const { outputSeconds } = JSON.parse(readFileSync(join(dir, 'out/talk.cut.json'), 'utf8')) as { outputSeconds: number }
    const odd = makeClip(dir, 'odd.mp4', [{ kind: 'tone', seconds: outputSeconds }], { videoSource: ODD_SOURCE, pixFmt: 'yuv444p' })

    const result = zoom(dir, odd, '--cut-list', join(dir, 'out/talk.cut.json'))

    expect(result.stderr).not.toContain('failed')
    expect(result.status).toBe(0)
    expect(sizeOf(join(dir, 'out/odd.zoom.mp4'))).toBe('80,44')
    expect(result.stdout.split('trimmed 1 px to an even size')).toHaveLength(2)
  })

  it('caption burns an odd-size video at an even size and says so once (fake transcriber)', () => {
    const dir = tempDir()
    const video = makeClip(dir, 'talk.cut.mp4', [{ kind: 'tone', seconds: 2 }], { videoSource: ODD_SOURCE, pixFmt: 'yuv444p' })
    const env = { VE_PYTHON: writeFakeTranscriber(dir, spoken(['Hey', 'everyone,', 'welcome', 'back.'])), VE_WHISPER_MODEL: writeFakeModel(dir) }

    const result = caption(dir, video, env)

    expect(result.stderr).not.toContain('failed')
    expect(result.status).toBe(0)
    expect(sizeOf(join(dir, 'out/talk.cut.captioned.mp4'))).toBe('80,44')
    expect(result.stdout.split('trimmed 1 px to an even size')).toHaveLength(2)
  })

  it('edit (cut, zoom, caption) finishes an odd-size clip at an even size and says so once (in the cut line; the later steps get an even picture)', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', pause, { videoSource: ODD_SOURCE, pixFmt: 'yuv444p' })
    const env = { ...process.env, VE_PYTHON: writeFakeTranscriber(dir, spoken(['Hey', 'everyone,', 'welcome', 'back.'])), VE_WHISPER_MODEL: writeFakeModel(dir) }

    const result = runCli(['edit', clip], { cwd: dir, env })

    expect(result.stderr).not.toContain('failed')
    expect(result.status).toBe(0)
    expect(sizeOf(join(dir, 'out/talk.edited.mp4'))).toBe('80,44')
    expect(result.stdout.split('trimmed 1 px to an even size').length - 1 + result.stderr.split('trimmed 1 px to an even size').length - 1).toBe(1)
  })
})
