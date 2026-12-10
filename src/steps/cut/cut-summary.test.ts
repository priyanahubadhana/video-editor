import { describe, expect, it } from 'vitest'
import { formatCutSummary } from './cut-summary.ts'

const list = { source: '/inbox/talk.mp4', style: 'normal', noiseDb: -35, sourceSeconds: 4, outputSeconds: 2.24, parts: [{ start: 0, end: 1.12 }, { start: 2.88, end: 4 }] }

describe('formatCutSummary', () => {
  it('prints source length, output length, percent removed, style and noise floor', () => {
    const summary = formatCutSummary({ list, videoPath: '/out/talk.cut.mp4', listPath: '/out/talk.cut.json', nothingToCut: false })

    expect(summary).toBe('4.00 s -> 2.24 s (44% removed), style normal, noise floor -35 dB')
  })
})
