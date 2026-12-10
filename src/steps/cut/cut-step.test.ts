import { afterEach, describe, expect, it } from 'vitest'
import { UserError } from '../../domain/user-error.ts'
import { cutStep } from './cut-step.ts'
import { parseStepArgs } from '../step.ts'
import { CALM_SETTINGS, NORMAL_SETTINGS } from './settings.ts'
import { NORMAL_STYLE, STYLES, type Style } from '../../domain/style.ts'
import { SAMPLE_STYLE_PATH } from '../../testing/sample-style.ts'

const rejected = (argv: string[]): UserError => {
  try { parseStepArgs(cutStep, argv) } catch (error) { if (error instanceof UserError) return error; throw error }
  throw new Error(`parseArgs accepted ${argv.join(' ')}`)
}

describe('cutStep.parse', () => {
  it('reads a plain cut: normal style, default folder', () => {
    expect(parseStepArgs(cutStep, ['talk.mp4'])).toEqual({ clip: 'talk.mp4', settings: NORMAL_SETTINGS, outDir: 'out' })
  })

  it('reads the style, the noise floor and the folder; --noise overrides the style number', () => {
    expect(parseStepArgs(cutStep, ['talk.mp4', '--style', 'calm', '--noise', '-30', '--out', 'edits'])).toEqual({
      clip: 'talk.mp4', settings: { ...CALM_SETTINGS, noiseDb: -30 }, outDir: 'edits',
    })
  })

  it.each([
    ['an unknown style, listing the styles', ['a.mp4', '--style', 'turbo'], 'turbo'],
    ['an unknown style, listing the styles', ['a.mp4', '--style', 'turbo'], 'calm, normal, punchy'],
    ['--style with no value', ['a.mp4', '--style'], 'calm, normal, punchy'],
    ['--noise with no value', ['a.mp4', '--noise'], '--noise needs a number'],
    ['--noise with an empty value', ['a.mp4', '--noise', ''], '--noise needs a number'],
    ['--noise with a non-numeric value', ['a.mp4', '--noise', 'loud'], '--noise needs a number'],
    ['an unknown flag, listing the valid flags', ['a.mp4', '--stlye', 'punchy'], '--style, --noise'],
    ['a repeated flag', ['a.mp4', '--style', 'calm', '--style', 'punchy'], '--style given twice'],
    ['a flag followed by another flag', ['a.mp4', '--out', '--style', 'calm'], '--out needs'],
    ['an empty --out', ['a.mp4', '--out', ''], '--out needs a folder'],
    ['an extra plain word', ['a.mp4', 'b.mp4'], 'Unknown option "b.mp4"'],
    ['no clip', [], 'Usage'],
  ])('refuses %s with exit 1', (_what, argv, message) => {
    const error = rejected(argv)

    expect(error.exitCode).toBe(1)
    expect(error.message).toContain(message)
  })
})

describe('cutStep.usage', () => {
  const added: string[] = []
  afterEach(() => { for (const id of added.splice(0)) (STYLES as Map<string, Style>).delete(id) })

  it('lists the style ids found in the styles data, so a new style shows up without touching the usage text', () => {
    (STYLES as Map<string, Style>).set('brisk', { ...NORMAL_STYLE, id: 'brisk' })
    added.push('brisk')

    expect(cutStep.usage()).toContain('calm|normal|punchy|brisk')
    expect(rejected(['a.mp4', '--style', 'turbo']).message).toContain('calm, normal, punchy, brisk')
  })
})

describe('cutStep.parse with a style preset file', () => {
  it('reads a .json preset given to --style: the cut uses its numbers and saves its id as the style', () => {
    expect(parseStepArgs(cutStep, ['talk.mp4', '--style', SAMPLE_STYLE_PATH])).toEqual({
      clip: 'talk.mp4', settings: { style: 'warm', noiseDb: -38, minSilence: 0.6, padding: 0.15 }, outDir: 'out',
    })
  })
})
