import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { probeSeconds, makeClip, makeVideoOnlyClip } from '../src/testing/make-clip.ts'
import { writeFakeModel, writeFakePython, writeFakeTranscriber } from '../src/testing/fake-transcriber.ts'
import { spoken } from '../src/testing/words.ts'
import { caption, cliPath, useTempDirs } from '../src/testing/run-cli.ts'

describe('caption command end to end (fake transcriber)', () => {
  const tempDir = useTempDirs('caption-e2e-')

  /** A clip, a fake transcriber that hears `words`, and the variables that point the CLI at it. */
  function setup(words = spoken(['Hey', 'everyone,', 'welcome', 'back.'])) {
    const dir = tempDir()
    const video = makeClip(dir, 'talk.cut.mp4', [{ kind: 'tone', seconds: 2 }])
    const env = { VE_PYTHON: writeFakeTranscriber(dir, words), VE_WHISPER_MODEL: writeFakeModel(dir) }
    return { dir, video, env }
  }

  it('writes the captioned video, the srt and the words next to each other in out/', () => {
    const { dir, video, env } = setup()

    const result = caption(dir, video, env)

    expect(result.status, result.stderr).toBe(0)
    expect(readdirSync(join(dir, 'out')).sort()).toEqual(['talk.cut.captioned.mp4', 'talk.cut.captioned.srt', 'talk.cut.captioned.words.json'])
    expect(probeSeconds(join(dir, 'out/talk.cut.captioned.mp4'))).toBeCloseTo(2, 1)
    expect(readFileSync(join(dir, 'out/talk.cut.captioned.srt'), 'utf8')).toBe(
      '1\n00:00:00,000 --> 00:00:01,000\nHey everyone, welcome\n\n2\n00:00:01,050 --> 00:00:01,550\nback.\n\n')
    expect(result.stdout).toContain('Captioned 4 words in 2 lines')
    expect(existsSync(join(dir, 'out/talk.cut.captioned.words.json'))).toBe(true)
  })

  it('applies --fix, tells Whisper the --words, leaves fillers out of the srt and keeps them marked in words.json', () => {
    const { dir, video, env } = setup([
      { text: 'Use', start: 0, end: 0.3 }, { text: 'Umm.', start: 0.3, end: 0.5 }, { text: 'a', start: 0.5, end: 0.7 }, { text: 'prompt', start: 0.7, end: 1 },
    ])
    writeFileSync(join(dir, 'fixes.txt'), '# mine\nA prompt => the prompt\n')
    writeFileSync(join(dir, 'words.txt'), 'Matt Pocock\n')

    const result = caption(dir, video, env, '--fix', join(dir, 'fixes.txt'), '--words', join(dir, 'words.txt'))

    expect(result.status, result.stderr).toBe(0)
    expect(readFileSync(join(dir, 'out/talk.cut.captioned.srt'), 'utf8')).toBe('1\n00:00:00,000 --> 00:00:01,000\nUse the prompt\n\n')
    const saved = JSON.parse(readFileSync(join(dir, 'out/talk.cut.captioned.words.json'), 'utf8')) as { words: { text: string; filler?: boolean }[] }
    expect(saved.words.map((word) => [word.text, word.filler === true])).toEqual([['Use', false], ['Umm.', true], ['the', false], ['prompt', false]])
    const args = JSON.parse(readFileSync(join(dir, 'fake-python.args'), 'utf8')) as string[]
    expect(args[3]).toBe('Prompt to Product. AI, Claude, prompts. Matt Pocock.')
  })

  it('stops with exit 1 and the line number for a bad fixes file, writing nothing', () => {
    const { dir, video, env } = setup()
    writeFileSync(join(dir, 'fixes.txt'), 'fine => ok\nbroken\n')

    const result = caption(dir, video, env, '--fix', join(dir, 'fixes.txt'))

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('fixes.txt line 2')
    expect(existsSync(join(dir, 'out'))).toBe(false)
  })

  it('leaves the input video exactly as it was (checksum and timestamp), also when it sits in inbox/, and writes only to --out', () => {
    const { dir, video, env } = setup()
    const inbox = join(dir, 'inbox')
    mkdirSync(inbox)
    const raw = join(inbox, 'talk.mp4')
    renameSync(video, raw)
    const before = { sum: createHash('sha256').update(readFileSync(raw)).digest('hex'), mtime: statSync(raw).mtimeMs }

    const result = caption(dir, raw, env, '--out', 'edits')

    expect(result.status, result.stderr).toBe(0)
    expect({ sum: createHash('sha256').update(readFileSync(raw)).digest('hex'), mtime: statSync(raw).mtimeMs }).toEqual(before)
    expect(readdirSync(inbox)).toEqual(['talk.mp4'])
    expect(readdirSync(join(dir, 'edits')).sort()).toEqual(['talk.captioned.mp4', 'talk.captioned.srt', 'talk.captioned.words.json'])
    expect(existsSync(join(dir, 'out'))).toBe(false)
  })

  it.each([
    ['inbox/', 'inbox'],
    ['INBOX/ in capitals (Windows)', 'INBOX'],
    ['a folder that reaches inbox/ through ..', 'edits/../inbox'],
    ['a symlink to inbox/', 'shortcut'],
  ])('refuses --out %s with exit 1 and writes nothing there', (_what, outDir) => {
    const { dir, video, env } = setup()
    mkdirSync(join(dir, 'inbox'))
    mkdirSync(join(dir, 'edits'))
    symlinkSync(join(dir, 'inbox'), join(dir, 'shortcut'))

    const result = caption(dir, video, env, '--out', outDir)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Refusing to write into inbox/')
    expect(readdirSync(join(dir, 'inbox'))).toEqual([])
  })

  it('never overwrites: a second run gets the -2 names and the first files stay as they were', () => {
    const { dir, video, env } = setup()
    caption(dir, video, env)
    const first = readFileSync(join(dir, 'out/talk.cut.captioned.srt'), 'utf8')

    const second = caption(dir, video, { ...env, VE_PYTHON: writeFakeTranscriber(dir, spoken(['Other'])) })

    expect(second.status, second.stderr).toBe(0)
    expect(readdirSync(join(dir, 'out')).sort()).toEqual([
      'talk.cut.captioned-2.mp4', 'talk.cut.captioned-2.srt', 'talk.cut.captioned-2.words.json',
      'talk.cut.captioned.mp4', 'talk.cut.captioned.srt', 'talk.cut.captioned.words.json',
    ])
    expect(readFileSync(join(dir, 'out/talk.cut.captioned.srt'), 'utf8')).toBe(first)
    expect(readFileSync(join(dir, 'out/talk.cut.captioned-2.srt'), 'utf8')).toContain('Other')
  })

  it('two runs at once each get their own names and both finish', async () => {
    const { dir, video, env } = setup()
    const run = (): Promise<number | null> => new Promise((done) => {
      spawn(process.execPath, [cliPath, 'caption', video], { cwd: dir, env: { ...process.env, ...env }, stdio: 'ignore' }).on('close', done)
    })

    const statuses = await Promise.all([run(), run()])

    expect(statuses).toEqual([0, 0])
    expect(readdirSync(join(dir, 'out')).sort()).toEqual([
      'talk.cut.captioned-2.mp4', 'talk.cut.captioned-2.srt', 'talk.cut.captioned-2.words.json',
      'talk.cut.captioned.mp4', 'talk.cut.captioned.srt', 'talk.cut.captioned.words.json',
    ])
  })

  it('exits 1 with one plain sentence and no files for a video with no audio', () => {
    const { dir, env } = setup()
    const video = makeVideoOnlyClip(dir, 'silent.mp4', 1)

    const result = caption(dir, video, env)

    expect(result.status).toBe(1)
    expect(result.stderr).toBe(`${video} has no audio track, so there is nothing to caption.\n`)
    expect(existsSync(join(dir, 'out'))).toBe(false)
  })

  it.each([
    ['the model is missing', (dir: string) => ({ VE_PYTHON: writeFakeTranscriber(dir, []), VE_WHISPER_MODEL: join(dir, 'nope.bin') }), 'The Whisper model file is missing'],
    ['Python is missing', (dir: string) => ({ VE_PYTHON: join(dir, 'no-python'), VE_WHISPER_MODEL: writeFakeModel(dir) }), 'Python was not found'],
    ['pywhispercpp is not installed', (dir: string) => ({ VE_PYTHON: writeFakePython(dir, { output: '', exitCode: 1, stderr: "Traceback (most recent call last):\nModuleNotFoundError: No module named 'pywhispercpp'\n" }), VE_WHISPER_MODEL: writeFakeModel(dir) }), "Whisper could not listen to the video: ModuleNotFoundError: No module named 'pywhispercpp'. Install it with: pip install pywhispercpp"],
    ['Whisper prints something that is not words', (dir: string) => ({ VE_PYTHON: writeFakePython(dir, { output: 'oops' }), VE_WHISPER_MODEL: writeFakeModel(dir) }), 'The transcriber gave an answer I cannot read'],
  ])('exits 2 with one plain sentence, no stack trace and no files, when %s', (_what, makeEnv, sentence) => {
    const dir = tempDir()
    const video = makeClip(dir, 'talk.cut.mp4', [{ kind: 'tone', seconds: 1 }])

    const result = caption(dir, video, makeEnv(dir))

    expect(result.status).toBe(2)
    expect(result.stderr.startsWith(sentence)).toBe(true)
    expect(result.stderr).not.toMatch(/\bat .*\.ts:\d+/)
    expect(existsSync(join(dir, 'out'))).toBe(false)
  })

  it('saves words.json with the source video, the words and the caption lines with their times', () => {
    const { dir, video, env } = setup()

    caption(dir, video, env)

    const saved = JSON.parse(readFileSync(join(dir, 'out/talk.cut.captioned.words.json'), 'utf8')) as { source: string; words: { text: string }[]; lines: { text: string; start: number; end: number }[] }
    expect(saved.source).toBe(video)
    expect(saved.words.map((word) => word.text)).toEqual(['Hey', 'everyone,', 'welcome', 'back.'])
    expect(saved.lines.map((line) => [line.text, Math.round(line.start * 100) / 100, Math.round(line.end * 100) / 100])).toEqual([['Hey everyone, welcome', 0, 1], ['back.', 1.05, 1.55]])
  })
})
