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

  it('sets the shortest pause it cuts where the built-in styles put it for that padding (a cut pause is gone from the finished video)', () => {
    const minSilenceFor = (pause: number): number | undefined => learnStyle('mine', [video({ cutPauses: [pause] })]).preset.cut?.minSilence

    // the built-ins' own pauses (2 x padding) give back their own minSilence; between them, the line between their numbers
    expect([0.12, 0.24, 0.4, 0.16].map(minSilenceFor)).toEqual([0.3, 0.5, 0.75, 0.37])
  })
})

describe('learnStyle extends', () => {
  it('builds on the built-in style closest in pace (the pause kept at a cut), normal when no cut was seen', () => {
    const extendsFor = (cutPauses: number[]): string => learnStyle('mine', [video({ cutPauses })]).preset.extends

    expect([[0.11], [0.4], [0.25], [0.16], [0.34], []].map(extendsFor)).toEqual(['punchy', 'calm', 'normal', 'punchy', 'calm', 'normal'])
  })
})

describe('learnStyle zoom', () => {
  it('punches in as far as the typical punch-in at a cut', () => {
    const { preset } = learnStyle('mine', [video({ shotChanges: 4, punches: [1.17, 1.18, 1.18, 1.19] })])

    expect(parseStyle(JSON.stringify(preset), 'style.json').zoom.strength).toBeCloseTo(1.18, 3)
  })
})
