import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseCutList } from '../src/domain/cut-list.ts'
import { makeRenderFailingBin } from '../src/testing/fake-ffmpeg.ts'
import { makeAudioOnlyClip, makeClip, makeMp3WithCoverArt, makeVideoOnlyClip, probeSeconds } from '../src/testing/make-clip.ts'
import { cliPath, cut, cutWithEnv, useTempDirs } from '../src/testing/run-cli.ts'

const sha = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex')

describe('cut command safety (end to end)', () => {
  const tempDir = useTempDirs('cut-safety-')
  const pause = [{ kind: 'tone', seconds: 1 }, { kind: 'silence', seconds: 2 }, { kind: 'tone', seconds: 1 }] as const

  it('running twice writes .cut.mp4 and .cut-2.mp4 and leaves the first file unchanged', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', pause)

    expect(cut(dir, clip).status).toBe(0)
    const firstHash = sha(join(dir, 'out/talk.cut.mp4'))
    const firstJson = readFileSync(join(dir, 'out/talk.cut.json'), 'utf8')
    expect(cut(dir, clip).status).toBe(0)

    expect(readdirSync(join(dir, 'out')).sort()).toEqual(['talk.cut-2.json', 'talk.cut-2.mp4', 'talk.cut.json', 'talk.cut.mp4'])
    expect(sha(join(dir, 'out/talk.cut.mp4'))).toBe(firstHash)
    expect(readFileSync(join(dir, 'out/talk.cut.json'), 'utf8')).toBe(firstJson)
  })

  it('three concurrent runs each succeed and leave three distinct mp4 + json pairs', async () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', pause)
    const run = () => new Promise<number | null>((done) => {
      spawn('node', [cliPath, 'cut', clip], { cwd: dir, stdio: 'ignore' }).on('close', done)
    })

    const codes = await Promise.all([run(), run(), run()])

    expect(codes).toEqual([0, 0, 0])
    expect(readdirSync(join(dir, 'out')).sort()).toEqual([
      'talk.cut-2.json', 'talk.cut-2.mp4', 'talk.cut-3.json', 'talk.cut-3.mp4', 'talk.cut.json', 'talk.cut.mp4',
    ])
    for (const name of ['talk.cut', 'talk.cut-2', 'talk.cut-3']) {
      expect(parseCutList(readFileSync(join(dir, `out/${name}.json`), 'utf8')).parts.length).toBeGreaterThan(0)
      expect(probeSeconds(join(dir, `out/${name}.mp4`))).toBeGreaterThan(0)
    }
  })

  it('a missing file exits 1 with a plain message and writes nothing', () => {
    const dir = tempDir()

    const result = cut(dir, join(dir, 'nope.mp4'))

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('nope.mp4')
    expect(result.stderr).toContain('not found')
    expect(result.stderr).not.toContain('    at ')
    expect(existsSync(join(dir, 'out'))).toBe(false)
  })

  it('a clip with no audio track exits 1 with a plain message and writes nothing', () => {
    const dir = tempDir()
    const clip = makeVideoOnlyClip(dir, 'mute.mp4', 2)

    const result = cut(dir, clip)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('no audio')
    expect(result.stderr).not.toContain('    at ')
    expect(existsSync(join(dir, 'out'))).toBe(false)
  })

  it.each(['talk.wav', 'talk.mp3'])('an audio-only file (%s) exits 1 with "no video in this file" and writes nothing', (name) => {
    const dir = tempDir()
    const clip = makeAudioOnlyClip(dir, name, 2)

    const result = cut(dir, clip)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('no video in this file')
    expect(result.stderr).not.toContain('    at ')
    expect(existsSync(join(dir, 'out'))).toBe(false)
  })

  it('an mp3 with cover art counts as audio-only: exits 1 with "no video in this file" and writes nothing', () => {
    const dir = tempDir()
    const clip = makeMp3WithCoverArt(dir, 'song.mp3', 2)

    const result = cut(dir, clip)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('no video in this file')
    expect(existsSync(join(dir, 'out'))).toBe(false)
  })

  it('an all-silent clip exits 1 with a plain message and writes nothing', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'quiet.mp4', [{ kind: 'silence', seconds: 3 }])

    const result = cut(dir, clip)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('only silence')
    expect(result.stderr).not.toContain('    at ')
    expect(existsSync(join(dir, 'out'))).toBe(false)
  })

  it('a clip with no pauses writes an output of the same length and says "nothing to cut"', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'steady.mp4', [{ kind: 'tone', seconds: 3 }])

    const result = cut(dir, clip)

    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('nothing to cut')
    expect(Math.abs(probeSeconds(join(dir, 'out/steady.cut.mp4')) - probeSeconds(clip))).toBeLessThanOrEqual(1 / 25)
    expect(parseCutList(readFileSync(join(dir, 'out/steady.cut.json'), 'utf8')).parts).toHaveLength(1)
  })

  it('leaves the raw clip byte for byte unchanged after a normal run, a no-pause run and a failed run', () => {
    const dir = tempDir()
    const talk = makeClip(dir, 'talk.mp4', pause)
    const steady = makeClip(dir, 'steady.mp4', [{ kind: 'tone', seconds: 2 }])
    const quiet = makeClip(dir, 'quiet.mp4', [{ kind: 'silence', seconds: 2 }])
    const before = [talk, steady, quiet].map(sha)

    cut(dir, talk)
    cut(dir, steady)
    cut(dir, quiet)

    expect([talk, steady, quiet].map(sha)).toEqual(before)
  })

  it('--out pointing inside inbox/ is refused with exit 1 and nothing is written', () => {
    const dir = tempDir()
    const inbox = join(dir, 'inbox')
    mkdirSync(inbox)
    const clip = makeClip(inbox, 'talk.mp4', pause)

    const result = cut(dir, clip, '--out', join(inbox, 'edits'))

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('inbox')
    expect(readdirSync(inbox)).toEqual(['talk.mp4'])
  })

  it('--out that is a symlink to inbox/ is refused and nothing is written', () => {
    const dir = tempDir()
    const inbox = join(dir, 'inbox')
    mkdirSync(inbox)
    const clip = makeClip(inbox, 'talk.mp4', pause)
    symlinkSync(inbox, join(dir, 'link'))

    const result = cut(dir, clip, '--out', 'link')

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('inbox')
    expect(readdirSync(inbox)).toEqual(['talk.mp4'])
  })

  it('an out/ that is a symlink to inbox/ is refused and nothing is written', () => {
    const dir = tempDir()
    const inbox = join(dir, 'inbox')
    mkdirSync(inbox)
    const clip = makeClip(inbox, 'talk.mp4', pause)
    symlinkSync(inbox, join(dir, 'out'))

    const result = cut(dir, clip)

    expect(result.status).toBe(1)
    expect(readdirSync(inbox)).toEqual(['talk.mp4'])
  })

  it('a new folder under a symlink to inbox/ is refused and not created', () => {
    const dir = tempDir()
    const inbox = join(dir, 'inbox')
    mkdirSync(inbox)
    const clip = makeClip(inbox, 'talk.mp4', pause)
    symlinkSync(inbox, join(dir, 'link'))

    const result = cut(dir, clip, '--out', 'link/new')

    expect(result.status).toBe(1)
    expect(readdirSync(inbox)).toEqual(['talk.mp4'])
  })

  it.each(['Inbox', 'INBOX'])('--out inside %s/ is refused (case does not matter)', (name) => {
    const dir = tempDir()
    const inbox = join(dir, name)
    mkdirSync(inbox)
    const clip = makeClip(dir, 'talk.mp4', pause)

    const result = cut(dir, clip, '--out', join(inbox, 'edits'))

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('inbox')
    expect(readdirSync(inbox)).toEqual([])
  })

  it.each([['--out', 'folder'], ['--style', 'style name'], ['--noise', 'number']])('%s followed by another flag says what it needs', (flag) => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', pause)
    const other = flag === '--out' ? '--style' : '--out'

    const result = cut(dir, clip, flag, other, 'calm')

    expect(result.status).toBe(1)
    expect(result.stderr).toContain(`${flag} needs`)
  })

  it('--out to another folder writes the outputs there', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', pause)

    const result = cut(dir, clip, '--out', join(dir, 'elsewhere'))

    expect(result.status, result.stderr).toBe(0)
    expect(readdirSync(join(dir, 'elsewhere')).sort()).toEqual(['talk.cut.json', 'talk.cut.mp4'])
  })

  it('--out pointing at an existing file exits 1 with a plain message (no stack trace) and leaves the file alone', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', pause)
    writeFileSync(join(dir, 'edits'), 'not a folder')

    const result = cut(dir, clip, '--out', 'edits')

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('edits')
    expect(result.stderr).toContain('is a file')
    expect(result.stderr).not.toContain('    at ')
    expect(readFileSync(join(dir, 'edits'), 'utf8')).toBe('not a folder')
  })

  it('an error nobody planned for (--out under a file) exits 2 with one plain line and no stack trace', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', pause)
    writeFileSync(join(dir, 'edits'), 'not a folder')

    const result = cut(dir, clip, '--out', 'edits/sub')

    expect(result.status).toBe(2)
    expect(result.stderr).toContain('Something went wrong')
    expect(result.stderr).not.toContain('    at ')
  })

  it('running from inside inbox/ is refused with exit 1 and outputs never land under inbox/', () => {
    const dir = tempDir()
    const inbox = join(dir, 'inbox')
    mkdirSync(inbox)
    const clip = makeClip(inbox, 'talk.mp4', pause)

    const result = cut(inbox, clip)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('inbox')
    expect(readdirSync(inbox)).toEqual(['talk.mp4'])
  })

  it('ffmpeg and ffprobe missing exits 2 with a plain message, no stack trace, nothing written', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', pause)
    const emptyBin = join(dir, 'empty-bin')
    mkdirSync(emptyBin)

    const result = cutWithEnv(dir, clip, { PATH: emptyBin })

    expect(result.status).toBe(2)
    expect(result.stderr).toContain('ffprobe')
    expect(result.stderr).toContain('not installed')
    expect(result.stderr).not.toContain('    at ')
    expect(existsSync(join(dir, 'out'))).toBe(false)
  })

  it("an ffmpeg failure exits 2 and shows the tool's last lines", () => {
    const dir = tempDir()
    const broken = join(dir, 'broken.mp4')
    writeFileSync(broken, 'this is not a video')

    const result = cut(dir, broken)

    expect(result.status).toBe(2)
    expect(result.stderr).toContain('ffprobe failed')
    expect(result.stderr).toContain('broken.mp4')
    expect(result.stderr).not.toContain('    at ')
    expect(existsSync(join(dir, 'out'))).toBe(false)
  })

  it('a render failure exits 2 with ffmpeg\'s last lines and leaves no .mp4 or .json behind', () => {
    const dir = tempDir()
    const clip = makeClip(dir, 'talk.mp4', pause)
    const bin = makeRenderFailingBin(dir)

    const result = cutWithEnv(dir, clip, { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH ?? ''}` })

    expect(result.status).toBe(2)
    expect(result.stderr).toContain('fake render failed')
    expect(result.stderr).not.toContain('    at ')
    expect(readdirSync(join(dir, 'out'))).toEqual([])
  })
})
