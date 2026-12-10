import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { UserError } from '../../domain/user-error.ts'
import { realOutputFolder } from '../../adapters/output-folder.ts'
import { useTempDirs } from '../../testing/run-cli.ts'
import { fakeFfmpeg, fakeOutputFolder, fakeTranscriber, fakeEnv, subtitlesIn } from '../../testing/fakes.ts'
import { parseFixes } from '../../domain/fixes.ts'
import { spoken } from '../../testing/words.ts'
import { runCaption, type WordsFile } from './caption-command.ts'
import type { Transcriber } from '../../adapters/whisper.ts'

describe('runCaption', () => {
  it('claims <name>.captioned, saves the words and the lines in words.json, and tells where the three files are', async () => {
    const output = fakeOutputFolder<WordsFile>()
    const words = spoken(['Hey', 'everyone,', 'welcome', 'back.'])

    const result = await runCaption('edits/talk.cut.mp4', { outDir: 'out' }, fakeEnv({ output, ffmpeg: fakeFfmpeg({ detectSilence: () => [] }), transcriber: fakeTranscriber(words) }))

    expect(output.events).toEqual(['assertWritable', 'claim talk.cut', 'writeText srt', 'commit'])
    expect(output.saved).toHaveLength(1)
    expect(output.saved[0]?.words).toEqual(words)
    expect(output.saved[0]?.lines.map((line) => line.text)).toEqual(['Hey everyone, welcome', 'back.'])
    expect(output.saved[0]?.source).toMatch(/edits[\\/]talk\.cut\.mp4$/)
    expect(result).toEqual({
      videoPath: '/fake/talk.cut.captioned.mp4', srtPath: '/fake/talk.cut.captioned.srt', wordsPath: '/fake/talk.cut.captioned.words.json',
      wordCount: 4, lineCount: 2,
    })
  })

  it('stops with a plain sentence (exit 1) and claims nothing when no words are heard', async () => {
    const output = fakeOutputFolder<WordsFile>()

    const failure = await runCaption('talk.mp4', { outDir: 'out' }, fakeEnv({ output, ffmpeg: fakeFfmpeg(), transcriber: fakeTranscriber([]) })).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(UserError)
    expect((failure as UserError).exitCode).toBe(1)
    expect((failure as UserError).message).toBe('talk.mp4 has no speech I could hear, so there is nothing to caption.')
    expect(output.events).toEqual(['assertWritable'])
  })

  it('burns the captions with the video size, the repo font folder and the claimed partial name, then removes its work files', async () => {
    const output = fakeOutputFolder<WordsFile>()
    const burned: { ass: string; assPath: string; fontsDir: string; target: string }[] = []
    const ffmpeg = fakeFfmpeg({
      videoSize: () => ({ width: 1280, height: 720 }),
      reencode: async (_video, filters, target) => {
        const { ass: assPath = '', fontsDir = '' } = subtitlesIn(filters) ?? {}
        burned.push({ ass: readFileSync(assPath, 'utf8'), assPath, fontsDir, target })
      },
    })

    await runCaption('talk.mp4', { outDir: 'out' }, fakeEnv({ output, ffmpeg, transcriber: fakeTranscriber(spoken(['Hello', 'world'])) }))

    expect(burned).toHaveLength(1)
    expect(burned[0]?.ass).toContain('PlayResX: 1280')
    expect(burned[0]?.ass).toContain('Hello world')
    expect(burned[0]?.fontsDir).toMatch(/assets[\\/]fonts$/)
    expect(existsSync(`${burned[0]?.fontsDir}/AtkinsonHyperlegible-Bold.ttf`)).toBe(true)
    expect(burned[0]?.target).toBe('/fake/talk.captioned.mp4')
    expect(existsSync(burned[0]?.assPath ?? '')).toBe(false)
  })

  it('gives the claimed name back and passes the error on when the burn fails', async () => {
    const output = fakeOutputFolder<WordsFile>()
    const ffmpeg = fakeFfmpeg({ reencode: async () => { throw new UserError('ffmpeg failed (exit 1)', 2) } })

    const failure = await runCaption('talk.mp4', { outDir: 'out' }, fakeEnv({ output, ffmpeg, transcriber: fakeTranscriber(spoken(['Hello'])) })).catch((error: unknown) => error)

    expect((failure as UserError).message).toBe('ffmpeg failed (exit 1)')
    expect(output.events).toEqual(['assertWritable', 'claim talk', 'abandon'])
  })

  it('fits the heard words to the speech (silence at -35 dB, 0.2 s) before it makes the lines and saves words.json', async () => {
    const output = fakeOutputFolder<WordsFile>()
    const heard: { text: string; start: number; end: number }[] = [{ text: 'Product.', start: 1, end: 3.9 }]
    const asked: unknown[] = []
    const ffmpeg = fakeFfmpeg({ detectSilence: (_clip, options) => { asked.push(options); return [{ start: 1.4, end: 4 }] } })

    await runCaption('talk.mp4', { outDir: 'out' }, fakeEnv({ output, ffmpeg, transcriber: fakeTranscriber(heard) }))

    expect(asked).toEqual([{ noiseDb: -35, minSilence: 0.2 }])
    expect(output.saved[0]?.words).toEqual([{ text: 'Product.', start: 1, end: 1.4 }])
    expect(output.saved[0]?.lines[0]?.end).toBe(1.5)
  })
})

describe('runCaption fillers', () => {
  it('leaves um and uh out of the lines and the srt but keeps them in words.json, marked filler', async () => {
    const output = fakeOutputFolder<WordsFile>()
    const heard = [
      { text: 'So', start: 0, end: 0.2 }, { text: 'Umm.', start: 0.2, end: 0.3 }, { text: 'we', start: 0.3, end: 0.5 },
      { text: 'uh', start: 0.5, end: 0.6 }, { text: 'begin.', start: 0.6, end: 1 },
    ]

    const result = await runCaption('talk.mp4', { outDir: 'out' }, fakeEnv({ output, ffmpeg: fakeFfmpeg({ detectSilence: () => [] }), transcriber: fakeTranscriber(heard) }))

    expect(output.saved[0]?.lines.map((line) => line.text)).toEqual(['So we begin.'])
    expect(output.saved[0]?.words.map((word) => [word.text, word.filler === true])).toEqual([['So', false], ['Umm.', true], ['we', false], ['uh', true], ['begin.', false]])
    expect(result.wordCount).toBe(3)
  })
})

describe('runCaption fixes', () => {
  it('applies the fixes after fitting the words and before the lines, and saves the fixed words in words.json', async () => {
    const output = fakeOutputFolder<WordsFile>()
    const fixes = parseFixes('a prompt => the prompt\ni => AI', 'fixes.txt')

    await runCaption('talk.mp4', { fixes, outDir: 'out' }, fakeEnv({ output, ffmpeg: fakeFfmpeg({ detectSilence: () => [] }), transcriber: fakeTranscriber(spoken(['Use', 'a', 'prompt', 'for', 'i.'])) }))

    expect(output.saved[0]?.lines.map((line) => line.text)).toEqual(['Use the prompt', 'for AI.'])
    expect(output.saved[0]?.words.map((word) => word.text)).toEqual(['Use', 'the', 'prompt', 'for', 'AI.'])
  })
})

describe('runCaption fixes that produce a filler-like word', () => {
  it('shows the word in the captions: the owner asked for it', async () => {
    const output = fakeOutputFolder<WordsFile>()

    await runCaption('talk.mp4', { fixes: parseFixes('hum => Hmm', 'fixes.txt'), outDir: 'out' }, fakeEnv({ output, ffmpeg: fakeFfmpeg({ detectSilence: () => [] }), transcriber: fakeTranscriber(spoken(['So', 'hum', 'we', 'begin.'])) }))

    expect(output.saved[0]?.words.map((word) => [word.text, word.filler === true])).toEqual([['So', false], ['Hmm', false], ['we', false], ['begin.', false]])
  })
})

describe('runCaption vocabulary', () => {
  it('tells the transcriber the extra words and keeps the channel name and the extra phrases on one line', async () => {
    const output = fakeOutputFolder<WordsFile>()
    const asked: (readonly string[] | undefined)[] = []
    const transcriber = { transcribe: async (_wav: string, _signal?: AbortSignal, extra?: readonly string[]) => { asked.push(extra); return spoken(['back', 'to', 'Prompt', 'to', 'Product.', 'Matt', 'Pocock', 'said']) } }

    await runCaption('talk.mp4', { extraWords: ['Matt Pocock'], outDir: 'out' }, fakeEnv({ output, ffmpeg: fakeFfmpeg({ detectSilence: () => [] }), transcriber }))

    expect(asked).toEqual([['Matt Pocock']])
    expect(output.saved[0]?.lines.map((line) => line.text)).toEqual(['back to', 'Prompt to Product.', 'Matt Pocock said'])
  })
})

describe('runCaption work folder', () => {
  const failures: readonly (readonly [string, Transcriber, Partial<Parameters<typeof fakeFfmpeg>[0]>])[] = [
    ['the transcriber fails', { transcribe: async () => { throw new UserError('Whisper is missing', 2) } }, {}],
    ['no words are heard', fakeTranscriber([]), {}],
    ['the silence detection fails', fakeTranscriber(spoken(['Hello'])), { detectSilence: () => { throw new UserError('ffmpeg failed', 2) } }],
    ['the burn fails', fakeTranscriber(spoken(['Hello'])), { reencode: async () => { throw new UserError('ffmpeg failed', 2) } }],
  ]

  it.each(failures)('removes its temp folder when %s', async (_name, transcriber, overrides) => {
    let wav = ''
    const ffmpeg = fakeFfmpeg({ extractAudio: async (_clip, path) => { wav = path; writeFileSync(path, 'audio') }, ...overrides })

    await runCaption('talk.mp4', { outDir: 'out' }, fakeEnv({ output: fakeOutputFolder<WordsFile>(), ffmpeg, transcriber })).catch(() => undefined)

    expect(wav).not.toBe('')
    expect(existsSync(dirname(wav))).toBe(false)
  })
})

describe('runCaption path attacks', () => {
  const tempDir = useTempDirs('caption-attack-')

  it('never writes through a dangling symlink planted at the partial name or the partial srt name', async () => {
    const dir = tempDir()
    const video = join(dir, 'inbox', 'victim.mp4') // neither target exists: both symlinks dangle
    const srt = join(dir, 'inbox', 'victim.srt')
    mkdirSync(join(dir, 'inbox'))
    mkdirSync(join(dir, 'out'))
    symlinkSync(video, join(dir, 'out', 'talk.captioned.partial.mp4'))
    symlinkSync(srt, join(dir, 'out', 'talk.captioned-2.partial.srt'))
    const ffmpeg = fakeFfmpeg({ reencode: async (_clip, _filters, path) => { writeFileSync(path, 'video') } })

    const result = await runCaption('talk.mp4', { outDir: 'out' }, fakeEnv({ output: realOutputFolder(join(dir, 'out')), ffmpeg, transcriber: fakeTranscriber(spoken(['Hello'])) }))

    expect(readdirSync(join(dir, 'inbox'))).toEqual([])
    expect(result.videoPath).toBe(join(dir, 'out', 'talk.captioned-3.mp4'))
  })

  it('makes lines of at most 2 words on a 9:16 video and 3 words on a landscape one (the layout\'s limits)', async () => {
    const heard = spoken(['one', 'two', 'six', 'ten'])
    const linesOn = async (width: number, height: number): Promise<string[]> => {
      const output = fakeOutputFolder<WordsFile>()
      await runCaption('talk.mp4', { outDir: 'out' }, fakeEnv({ output, ffmpeg: fakeFfmpeg({ videoSize: () => ({ width, height }), detectSilence: () => [] }), transcriber: fakeTranscriber(heard) }))
      return output.saved[0]?.lines.map((line) => line.text) ?? []
    }

    expect(await linesOn(1080, 1920)).toEqual(['one two', 'six ten'])
    expect(await linesOn(1920, 1080)).toEqual(['one two six', 'ten'])
  })
})
