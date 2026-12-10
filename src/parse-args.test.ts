import { describe, expect, it } from 'vitest'
import { UserError } from './domain/user-error.ts'
import { parseArgs } from './parse-args.ts'
import { CALM_SETTINGS, NORMAL_SETTINGS } from './steps/cut/settings.ts'

const rejected = (argv: string[]): UserError => {
  try { parseArgs(argv) } catch (error) { if (error instanceof UserError) return error; throw error }
  throw new Error(`parseArgs accepted ${argv.join(' ')}`)
}

describe('parseArgs', () => {
  it('reads a plain cut: normal style, default folder', () => {
    expect(parseArgs(['cut', 'talk.mp4'])).toEqual({ command: 'cut', clip: 'talk.mp4', settings: NORMAL_SETTINGS, outDir: 'out' })
  })

  it('reads the style, the noise floor and the folder; --noise overrides the style number', () => {
    expect(parseArgs(['cut', 'talk.mp4', '--style', 'calm', '--noise', '-30', '--out', 'edits'])).toEqual({
      command: 'cut', clip: 'talk.mp4', settings: { ...CALM_SETTINGS, noiseDb: -30 }, outDir: 'edits',
    })
  })

  it.each([
    ['an unknown style, listing the styles', ['cut', 'a.mp4', '--style', 'turbo'], 'turbo'],
    ['an unknown style, listing the styles', ['cut', 'a.mp4', '--style', 'turbo'], 'calm, normal, punchy'],
    ['--style with no value', ['cut', 'a.mp4', '--style'], 'calm, normal, punchy'],
    ['--noise with no value', ['cut', 'a.mp4', '--noise'], '--noise needs a number'],
    ['--noise with an empty value', ['cut', 'a.mp4', '--noise', ''], '--noise needs a number'],
    ['--noise with a non-numeric value', ['cut', 'a.mp4', '--noise', 'loud'], '--noise needs a number'],
    ['an unknown flag, listing the valid flags', ['cut', 'a.mp4', '--stlye', 'punchy'], '--style, --noise'],
    ['a repeated flag', ['cut', 'a.mp4', '--style', 'calm', '--style', 'punchy'], '--style given twice'],
    ['a flag followed by another flag', ['cut', 'a.mp4', '--out', '--style', 'calm'], '--out needs'],
    ['an empty --out', ['cut', 'a.mp4', '--out', ''], '--out needs a folder'],
    ['an extra plain word', ['cut', 'a.mp4', 'b.mp4'], 'Unknown option "b.mp4"'],
    ['no clip', ['cut'], 'Usage'],
    ['an unknown command', ['captions', 'a.mp4'], 'Commands:'],
    ['no command', [], 'Usage'],
  ])('refuses %s with exit 1', (_what, argv, message) => {
    const error = rejected(argv)

    expect(error.exitCode).toBe(1)
    expect(error.message).toContain(message)
  })
})
