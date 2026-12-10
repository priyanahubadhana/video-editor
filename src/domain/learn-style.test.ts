import { describe, expect, it } from 'vitest'
import { learnStyle, type VideoMeasures } from './learn-style.ts'
import { parseStyle } from './style.ts'

/** One reference video's measures: 60 s, no cuts seen, unless overridden. */
const video = (overrides: Partial<VideoMeasures> = {}): VideoMeasures => ({ name: 'a.mp4', seconds: 60, cutPauses: [], shotChanges: 0, punches: [], ...overrides })

describe('learnStyle pace', () => {
  it('keeps half the typical pause at a cut as padding, in a preset the editor reads', () => {
    const { preset } = learnStyle('my-channel', [video({ cutPauses: [0.38, 0.4, 0.4, 0.42, 0.9] })])

    const style = parseStyle(JSON.stringify(preset), 'style.json')
    expect(style.id).toBe('my-channel')
    expect(style.cut.padding).toBeCloseTo(0.2, 3)
  })
})
