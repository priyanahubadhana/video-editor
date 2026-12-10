import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { useTempDirs } from '../../testing/run-cli.ts'
import { UserError } from '../../domain/user-error.ts'
import { parseStepArgs } from '../step.ts'
import { captionStep } from './caption-step.ts'

const rejected = (argv: string[]): UserError => {
  try { parseStepArgs(captionStep, argv) } catch (error) { if (error instanceof UserError) return error; throw error }
  throw new Error(`parse accepted ${argv.join(' ')}`)
}

describe('captionStep.parse', () => {
  it('reads the video and the folder (default out)', () => {
    expect(parseStepArgs(captionStep, ['talk.cut.mp4'])).toEqual({ video: 'talk.cut.mp4', outDir: 'out' })
    expect(parseStepArgs(captionStep, ['talk.cut.mp4', '--out', 'edits'])).toEqual({ video: 'talk.cut.mp4', outDir: 'edits' })
  })

  it.each([
    ['no video', [], 'Usage: node src/cli.ts caption <video>'],
    ['an empty --out', ['a.mp4', '--out', ''], '--out needs a folder'],
    ['--out with no value', ['a.mp4', '--out'], '--out needs a folder'],
    ['an unknown flag', ['a.mp4', '--style', 'x'], 'Valid flags: --out'],
  ])('refuses %s with exit 1', (_what, argv, message) => {
    const error = rejected(argv)

    expect(error.exitCode).toBe(1)
    expect(error.message).toContain(message)
  })
})

describe('captionStep.parse --words and --fix', () => {
  const tempDir = useTempDirs('caption-step-')

  it('reads the words file and the fixes file when they are given', () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'words.txt'), '# mine\nMatt Pocock\n')
    writeFileSync(join(dir, 'fixes.txt'), 'a prompt => the prompt\n')

    const args = parseStepArgs(captionStep, ['a.mp4', '--words', join(dir, 'words.txt'), '--fix', join(dir, 'fixes.txt')])

    expect(args).toEqual({
      video: 'a.mp4', outDir: 'out', extraWords: ['Matt Pocock'], fixes: [{ wrong: ['a', 'prompt'], right: ['the', 'prompt'] }],
    })
  })

  it.each([
    ['a missing words file', ['--words', 'nope-words.txt'], '--words: I cannot read nope-words.txt'],
    ['a missing fixes file', ['--fix', 'nope-fixes.txt'], '--fix: I cannot read nope-fixes.txt'],
  ])('refuses %s with exit 1', (_what, flags, message) => {
    const error = rejected(['a.mp4', ...flags])

    expect(error.exitCode).toBe(1)
    expect(error.message).toBe(message + '. Check the path.')
  })

  it('refuses a fixes file with a bad line, naming the file and the line number, before anything runs', () => {
    const file = join(tempDir(), 'fixes.txt')
    writeFileSync(file, 'ok => fine\nbroken line\n')

    const error = rejected(['a.mp4', '--fix', file])

    expect(error.exitCode).toBe(1)
    expect(error.message).toContain(`${file} line 2`)
  })

  it('lists the new flags in the usage line', () => {
    expect(captionStep.usage()).toBe('caption <video> [--out <folder>] [--words <words.txt>] [--fix <fixes.txt>]')
  })
})
