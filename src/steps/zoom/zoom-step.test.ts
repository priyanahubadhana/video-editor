import { describe, expect, it } from 'vitest'
import { UserError } from '../../domain/user-error.ts'
import { parseStepArgs } from '../step.ts'
import { zoomStep } from './zoom-step.ts'

const rejected = (argv: string[]): UserError => {
  try { parseStepArgs(zoomStep, argv) } catch (error) { if (error instanceof UserError) return error; throw error }
  throw new Error(`parse accepted ${argv.join(' ')}`)
}

describe('zoomStep.parse', () => {
  it('reads the video and the folder (default out), leaving strength, focus and cut list to their defaults', () => {
    expect(parseStepArgs(zoomStep, ['talk.cut.mp4'])).toEqual({ video: 'talk.cut.mp4', outDir: 'out', focus: { x: 0.5, y: 0.4 } })
    expect(parseStepArgs(zoomStep, ['talk.cut.mp4', '--out', 'edits'])).toEqual({ video: 'talk.cut.mp4', outDir: 'edits', focus: { x: 0.5, y: 0.4 } })
  })
})

describe('zoomStep.parse flags', () => {
  it('reads --cut-list, a strength by style name or by number, and --focus', () => {
    expect(parseStepArgs(zoomStep, ['a.mp4', '--cut-list', 'x.cut.json', '--strength', 'punchy', '--focus', '0.3,0.6'])).toEqual({
      video: 'a.mp4', outDir: 'out', cutList: 'x.cut.json', strength: 1.18, focus: { x: 0.3, y: 0.6 },
    })
    expect(parseStepArgs(zoomStep, ['a.mp4', '--strength', '1.25']).strength).toBe(1.25)
  })
})

describe('zoomStep.parse strength names and limits', () => {
  it('turns calm, normal and punchy into 1.06, 1.12 and 1.18, and accepts both ends of the number range, 1 and 1.3', () => {
    const strengthOf = (text: string): number | undefined => parseStepArgs(zoomStep, ['a.mp4', '--strength', text]).strength

    expect(['calm', 'normal', 'punchy', '1', '1.3'].map(strengthOf)).toEqual([1.06, 1.12, 1.18, 1, 1.3])
  })
})

describe('zoomStep.parse refusals', () => {
  it.each([
    ['no video', [], 'Usage: node src/cli.ts zoom <cut video>'],
    ['an empty --out', ['a.mp4', '--out', ''], '--out needs a folder'],
    ['an unknown strength name', ['a.mp4', '--strength', 'huge'], '--strength needs a style'],
    ['a strength under 1', ['a.mp4', '--strength', '0.9'], '--strength needs a style'],
    ['a strength over 1.3', ['a.mp4', '--strength', '1.31'], '--strength needs a style'],
    ['an empty strength', ['a.mp4', '--strength', ' '], '--strength needs a style'],
    ['a strength written in hex (0x1 is 1 to a plain Number())', ['a.mp4', '--strength', '0x1'], '--strength needs a style'],
    ['a focus with one number', ['a.mp4', '--focus', '0.5'], '--focus needs two numbers'],
    ['a focus with three numbers', ['a.mp4', '--focus', '0.5,0.4,0.1'], '--focus needs two numbers'],
    ['a focus outside the picture', ['a.mp4', '--focus', '0.5,1.2'], '--focus needs two numbers'],
    ['a focus with an empty number', ['a.mp4', '--focus', '0.5,'], '--focus needs two numbers'],
    ['an unknown flag', ['a.mp4', '--style', 'x'], 'Valid flags: --cut-list, --strength, --focus, --out'],
  ])('refuses %s with exit 1', (_what, argv, message) => {
    const error = rejected(argv)

    expect(error.exitCode).toBe(1)
    expect(error.message).toContain(message)
  })
})

describe('zoomStep.format', () => {
  it('counts a push that starts from no zoom as a zoomed stretch, next to a punch-in', () => {
    const plan = { strength: 1.12, focus: { x: 0.5, y: 0.4 }, stretches: [{ start: 0, end: 8, from: 1, to: 1.03 }, { start: 8, end: 10, from: 1.12, to: 1.12 }] }

    expect(zoomStep.format({ plan, videoPath: 'out/talk.cut.zoom.mp4', planPath: 'out/talk.cut.zoom.json' })).toBe('Zoomed in on 2 stretches: out/talk.cut.zoom.mp4 (plan: out/talk.cut.zoom.json)')
  })
})
