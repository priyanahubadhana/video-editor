import { describe, expect, it } from 'vitest'
import { parseStepArgs } from '../step.ts'
import { zoomStep } from './zoom-step.ts'

describe('zoomStep.parse', () => {
  it('reads the video and the folder (default out), leaving strength, focus and cut list to their defaults', () => {
    expect(parseStepArgs(zoomStep, ['talk.cut.mp4'])).toEqual({ video: 'talk.cut.mp4', outDir: 'out', focus: { x: 0.5, y: 0.4 } })
    expect(parseStepArgs(zoomStep, ['talk.cut.mp4', '--out', 'edits'])).toEqual({ video: 'talk.cut.mp4', outDir: 'edits', focus: { x: 0.5, y: 0.4 } })
  })
})
