import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { UserError } from '../../domain/user-error.ts'
import { fakeFfmpeg, fakeOutputFolder, fakeTranscriber } from '../../testing/fakes.ts'
import { spoken } from '../../testing/words.ts'
import { runCaption, type WordsFile } from './caption-command.ts'

describe('runCaption', () => {
  it('claims <name>.captioned, saves the words and the lines in words.json, and tells where the three files are', async () => {
    const output = fakeOutputFolder<WordsFile>()
    const words = spoken(['Hey', 'everyone,', 'welcome', 'back.'])

    const result = await runCaption({ video: 'edits/talk.cut.mp4', output, ffmpeg: fakeFfmpeg({ detectSilence: () => [] }), transcriber: fakeTranscriber(words) })

    expect(output.events).toEqual(['assertWritable', 'claim talk.cut', 'writeText srt', 'commit'])
    expect(output.saved).toHaveLength(1)
    expect(output.saved[0]?.words).toEqual(words)
    expect(output.saved[0]?.lines.map((line) => line.text)).toEqual(['Hey everyone, welcome', 'back.'])
    expect(output.saved[0]?.source).toMatch(/edits[\\/]talk\.cut\.mp4$/)
    expect(result).toEqual({
      videoPath: '/fake/talk.cut.captioned.mp4', srtPath: '/fake/talk.cut.captioned.srt', wordsPath: '/fake/talk.cut.captioned.json',
      wordCount: 4, lineCount: 2,
    })
  })

  it('stops with a plain sentence (exit 1) and claims nothing when no words are heard', async () => {
    const output = fakeOutputFolder<WordsFile>()

    const failure = await runCaption({ video: 'talk.mp4', output, ffmpeg: fakeFfmpeg(), transcriber: fakeTranscriber([]) }).catch((error: unknown) => error)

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
      burnSubtitles: async (_video, assPath, fontsDir, target) => { burned.push({ ass: readFileSync(assPath, 'utf8'), assPath, fontsDir, target }) },
    })

    await runCaption({ video: 'talk.mp4', output, ffmpeg, transcriber: fakeTranscriber(spoken(['Hello', 'world'])) })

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
    const ffmpeg = fakeFfmpeg({ burnSubtitles: async () => { throw new UserError('ffmpeg failed (exit 1)', 2) } })

    const failure = await runCaption({ video: 'talk.mp4', output, ffmpeg, transcriber: fakeTranscriber(spoken(['Hello'])) }).catch((error: unknown) => error)

    expect((failure as UserError).message).toBe('ffmpeg failed (exit 1)')
    expect(output.events).toEqual(['assertWritable', 'claim talk', 'abandon'])
  })

  it('fits the heard words to the speech (silence at -35 dB, 0.2 s) before it makes the lines and saves words.json', async () => {
    const output = fakeOutputFolder<WordsFile>()
    const heard: { text: string; start: number; end: number }[] = [{ text: 'Product.', start: 1, end: 3.9 }]
    const asked: unknown[] = []
    const ffmpeg = fakeFfmpeg({ detectSilence: (_clip, options) => { asked.push(options); return [{ start: 1.4, end: 4 }] } })

    await runCaption({ video: 'talk.mp4', output, ffmpeg, transcriber: fakeTranscriber(heard) })

    expect(asked).toEqual([{ noiseDb: -35, minSilence: 0.2 }])
    expect(output.saved[0]?.words).toEqual([{ text: 'Product.', start: 1, end: 1.4 }])
    expect(output.saved[0]?.lines[0]?.end).toBe(1.5)
  })
})
