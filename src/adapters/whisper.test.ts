import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writeFakeModel, writeFakeTranscriber } from '../testing/fake-transcriber.ts'
import { useTempDirs } from '../testing/run-cli.ts'
import { createTranscriber } from './whisper.ts'

describe('createTranscriber', () => {
  const tempDir = useTempDirs('whisper-')

  it('runs the interpreter in VE_PYTHON on scripts/transcribe.py with the model in VE_WHISPER_MODEL and the wav, and returns the words it prints', async () => {
    const dir = tempDir()
    const words = [{ text: 'Hey', start: 0.5, end: 0.8 }, { text: 'there', start: 0.9, end: 1.2 }]
    const python = writeFakeTranscriber(dir, words)
    const model = writeFakeModel(dir)

    const heard = await createTranscriber({ VE_PYTHON: python, VE_WHISPER_MODEL: model }).transcribe('/work/audio.wav')

    expect(heard).toEqual(words)
    const args = JSON.parse(readFileSync(join(dir, 'fake-python.args'), 'utf8')) as string[]
    expect(args[0]).toMatch(/scripts[\\/]transcribe\.py$/)
    expect(args.slice(1, 3)).toEqual([model, '/work/audio.wav'])
  })
})
