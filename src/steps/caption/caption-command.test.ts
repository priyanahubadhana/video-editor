import { describe, expect, it } from 'vitest'
import { UserError } from '../../domain/user-error.ts'
import { fakeFfmpeg, fakeOutputFolder, fakeTranscriber } from '../../testing/fakes.ts'
import { spoken } from '../../testing/words.ts'
import { runCaption, type WordsFile } from './caption-command.ts'

describe('runCaption', () => {
  it('claims <name>.captioned, saves the words and the lines in words.json, and tells where the three files are', async () => {
    const output = fakeOutputFolder<WordsFile>()
    const words = spoken(['Hey', 'everyone,', 'welcome', 'back.'])

    const result = await runCaption({ video: 'edits/talk.cut.mp4', output, ffmpeg: fakeFfmpeg(), transcriber: fakeTranscriber(words) })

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
})
