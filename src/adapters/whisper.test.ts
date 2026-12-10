import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SetupError, UserError } from '../domain/user-error.ts'
import { writeFakeModel, writeFakePython, writeFakeTranscriber } from '../testing/fake-transcriber.ts'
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

  it('gives Whisper the channel words, and the owner\'s extra words after them', async () => {
    const dir = tempDir()
    const python = writeFakeTranscriber(dir, [])
    const env = { VE_PYTHON: python, VE_WHISPER_MODEL: writeFakeModel(dir) }
    const promptOf = (): string => readFileSync(join(dir, 'fake-python.stdin'), 'utf8')

    await createTranscriber(env).transcribe('/work/audio.wav')
    expect(promptOf()).toBe('Prompt to Product. AI, Claude, prompts.')

    await createTranscriber(env).transcribe('/work/audio.wav', undefined, ['Matt Pocock', 'Pydantic'])
    expect(promptOf()).toBe('Prompt to Product. AI, Claude, prompts. Matt Pocock, Pydantic.')
  })

  it('hands Whisper its prompt on standard input, never on the command line (a long prompt would pass the Windows limit)', async () => {
    const dir = tempDir()
    const python = writeFakeTranscriber(dir, [])
    const env = { VE_PYTHON: python, VE_WHISPER_MODEL: writeFakeModel(dir) }

    await createTranscriber(env).transcribe('/work/audio.wav', undefined, ['Matt Pocock'])

    expect(JSON.parse(readFileSync(join(dir, 'fake-python.args'), 'utf8'))).toHaveLength(3)
    expect(readFileSync(join(dir, 'fake-python.stdin'), 'utf8')).toBe('Prompt to Product. AI, Claude, prompts. Matt Pocock.')
  })

  it('says in one plain sentence (exit 2) that the Whisper model is missing, before running anything', async () => {
    const dir = tempDir()
    const python = writeFakeTranscriber(dir, [])
    const model = join(dir, 'ggml-base.en.bin')

    const failure = await createTranscriber({ VE_PYTHON: python, VE_WHISPER_MODEL: model }).transcribe('/work/audio.wav').catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(UserError)
    expect((failure as UserError).exitCode).toBe(2)
    expect((failure as UserError).message).toBe(`The Whisper model file is missing (${model}). Download ggml-base.en.bin into the models folder, or set VE_WHISPER_MODEL to where it is.`)
    expect(existsSync(join(dir, 'fake-python.args'))).toBe(false)
  })

  it('says in one plain sentence (exit 2) that Python is missing, naming what it looked for', async () => {
    const dir = tempDir()
    const model = writeFakeModel(dir)
    const python = join(dir, 'no-such-python')

    const failure = await createTranscriber({ VE_PYTHON: python, VE_WHISPER_MODEL: model }).transcribe('/work/audio.wav').catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(UserError)
    expect((failure as UserError).exitCode).toBe(2)
    expect((failure as UserError).message).toBe(`Python was not found (${python}). Install Python 3 and then run: pip install pywhispercpp. Or set VE_PYTHON to the Python that has it.`)
  })

  it('says in plain words that Python could not be started, naming the path and VE_PYTHON, when the interpreter cannot run', async () => {
    const dir = tempDir()
    const model = writeFakeModel(dir)

    const failure = await createTranscriber({ VE_PYTHON: dir, VE_WHISPER_MODEL: model }).transcribe('/work/audio.wav').catch((error: unknown) => error)

    expect((failure as UserError).exitCode).toBe(2)
    expect((failure as UserError).message).toBe(`Python could not be started from ${dir}; set VE_PYTHON to your Python program.`)
    expect((failure as UserError).details).toContain('EACCES')
  })

  it('on Windows with VE_PYTHON unset looks for the py launcher, and its install advice says py -m pip', async () => {
    const model = writeFakeModel(tempDir())

    const failure = await createTranscriber({ VE_WHISPER_MODEL: model }, 'win32').transcribe('/work/audio.wav').catch((error: unknown) => error)

    expect((failure as UserError).message).toBe('Python was not found (py). Install Python 3 and then run: py -m pip install pywhispercpp. Or set VE_PYTHON to the Python that has it.')
  })

  it('gives pip advice, with no Python error name, only when pywhispercpp is not installed', async () => {
    const dir = tempDir()
    const model = writeFakeModel(dir)
    const python = writeFakePython(dir, { output: '', exitCode: 1, stderr: "Traceback...\nModuleNotFoundError: No module named 'pywhispercpp'\n" })

    const failure = await createTranscriber({ VE_PYTHON: python, VE_WHISPER_MODEL: model }).transcribe('/work/audio.wav').catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(UserError)
    expect((failure as UserError).exitCode).toBe(2)
    expect((failure as UserError).message).toBe('Whisper is not installed. Install it with: pip install pywhispercpp')
  })

  it('says the model file looks broken, and does not blame pywhispercpp, when the model fails to load', async () => {
    const dir = tempDir()
    const model = writeFakeModel(dir)
    const python = writeFakePython(dir, { output: '', exitCode: 1, stderr: "whisper_init_from_file_with_params_no_state: failed to load model\nTraceback (most recent call last):\nRuntimeError: bad magic\n" })

    const failure = await createTranscriber({ VE_PYTHON: python, VE_WHISPER_MODEL: model }).transcribe('/work/audio.wav').catch((error: unknown) => error)

    expect((failure as UserError).exitCode).toBe(2)
    expect((failure as UserError).message).toBe('The speech model file looks broken or incomplete: download ggml-base.en.bin again into models/.')
    expect((failure as UserError).details).toContain('RuntimeError: bad magic')
  })

  it('fails with the plain unreadable-answer sentence (exit 2) when the script prints something that is not words', async () => {
    const dir = tempDir()
    const model = writeFakeModel(dir)
    const python = writeFakePython(dir, { output: 'whisper says hi' })

    const failure = await createTranscriber({ VE_PYTHON: python, VE_WHISPER_MODEL: model }).transcribe('/work/audio.wav').catch((error: unknown) => error)

    expect((failure as UserError).exitCode).toBe(2)
    expect((failure as UserError).message).toMatch(/^The transcriber gave an answer I cannot read/)
  })
})

describe('createTranscriber check', () => {
  const tempDir = useTempDirs('whisper-check-')

  it('rejects with a SetupError when the model file is missing, without running Python', async () => {
    const dir = tempDir()
    const model = join(dir, 'ggml-base.en.bin')

    const failure = await createTranscriber({ VE_PYTHON: writeFakeTranscriber(dir, []), VE_WHISPER_MODEL: model }).check?.().then(() => 'no error', (error: unknown) => error)

    expect(failure instanceof SetupError ? failure.message : failure).toBe(`The Whisper model file is missing (${model}). Download ggml-base.en.bin into the models folder, or set VE_WHISPER_MODEL to where it is.`)
    expect(existsSync(join(dir, 'fake-python.args'))).toBe(false)
  })

  it('runs the script with --check only, and rejects with a SetupError when Whisper is not installed', async () => {
    const dir = tempDir()
    const python = writeFakePython(dir, { output: '', exitCode: 1, stderr: "ModuleNotFoundError: No module named 'pywhispercpp'" })

    const failure = await createTranscriber({ VE_PYTHON: python, VE_WHISPER_MODEL: writeFakeModel(dir) }, 'linux').check?.().then(() => 'no error', (error: unknown) => error)

    expect(failure instanceof SetupError ? failure.message : failure).toBe('Whisper is not installed. Install it with: pip install pywhispercpp')
    expect((JSON.parse(readFileSync(join(dir, 'fake-python.args'), 'utf8')) as string[]).slice(1)).toEqual(['--check'])
  })
})

