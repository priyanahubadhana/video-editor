import { describe, expect, it } from 'vitest'
import { parseStepArgs } from '../step.ts'
import { zoomStep } from './zoom-step.ts'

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
