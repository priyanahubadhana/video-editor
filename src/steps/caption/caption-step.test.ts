import { describe, expect, it } from 'vitest'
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
