import { describe, expect, it } from 'vitest'
import { learnStyle, type VideoMeasures } from './learn-style.ts'
import { parseStyle } from './style.ts'
import type { CaptionsSeen } from './caption-frames.ts'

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

describe('learnStyle report', () => {
  it('says in plain words what it found and what it set', () => {
    const { report } = learnStyle('mine', [video({ name: 'fast.mp4', seconds: 60, cutPauses: [0.12], shotChanges: 28, punches: [1.18], words: 150, lufs: -14.2 })])

    expect(report).toContain('Learned from 1 video: fast.mp4')
    expect(report).toContain('Pauses kept at cuts: about 0.12 s, so padding 0.06 s; pauses from 0.3 s are cut')
    expect(report).toContain('A cut every 2.1 s (28 a minute)')
    expect(report).toContain('Punch-in zoom at cuts: 1.18 (18% closer)')
    expect(report).toContain('Speech: about 150 words a minute')
    expect(report).toContain('Loudness: about -14 LUFS (in this report only: the editor has no voice setting yet)')
    expect(report).toContain('Built on: punchy, the closest built-in style in pace')
    expect(report).toContain('Unsure: none')
  })
})

describe('learnStyle shortest cut pause', () => {
  it('says the shortest pause it cuts is estimated, not measured', () => {
    const { report } = learnStyle('mine', [video({ cutPauses: [0.4] })])

    expect(report).toContain('pauses from 0.75 s are cut. That one is estimated from the kept pause, not measured: a finished video no longer has the pauses that were cut.')
  })
})

describe('learnStyle from one video', () => {
  it('says the numbers are a first guess', () => {
    const { report } = learnStyle('mine', [video({ name: 'only.mp4', cutPauses: [0.4] })])

    expect(report).toContain('Learned from one video only: treat these numbers as a first guess.')
  })
})

describe('learnStyle across videos', () => {
  it('takes the median of the videos and names each number they disagree on by more than 25%', () => {
    const { preset, report } = learnStyle('mine', [
      video({ name: 'a.mp4', cutPauses: [0.38], shotChanges: 30, punches: [1.12], lufs: -14 }),
      video({ name: 'b.mp4', cutPauses: [0.4], shotChanges: 29, punches: [1.12], lufs: -16 }),
      video({ name: 'c.mp4', cutPauses: [0.6], shotChanges: 31, punches: [1.12], lufs: -15 }),
    ])

    expect(preset.cut?.padding).toBe(0.2)
    expect(report).toContain('Unsure (the videos disagree by more than 25%): pauses kept at cuts (0.38 s to 0.6 s).')
  })

  it('judges punch-ins by how much closer they go, not by the strength number (10% and 14% closer disagree by a third)', () => {
    const { report } = learnStyle('mine', [
      video({ name: 'a.mp4', cutPauses: [0.4], shotChanges: 30, punches: [1.1] }),
      video({ name: 'b.mp4', cutPauses: [0.4], shotChanges: 30, punches: [1.12] }),
      video({ name: 'c.mp4', cutPauses: [0.4], shotChanges: 30, punches: [1.14] }),
    ])

    expect(report).toContain('Unsure (the videos disagree by more than 25%): punch-in zoom (1.1 to 1.14).')
  })
})

describe('learnStyle with little to go on', () => {
  it('leaves out what no video showed, so the preset takes it from normal, and says so', () => {
    const { preset, report } = learnStyle('quiet', [video({ name: 'still.mp4' })])

    expect(preset).toEqual({ id: 'quiet', version: 1, extends: 'normal' })
    expect(report).toContain('Pauses kept at cuts: not seen (no pause at a cut), so the cut comes from normal.')
    expect(report).toContain('Punch-in zoom at cuts: not seen, so the zoom comes from normal.')
    expect(report).toContain('Loudness: not measured (no sound).')
  })

  it('marks a number no video showed as unsure, never as learned', () => {
    const { report } = learnStyle('quiet', [video({ name: 'still.mp4' })])

    expect(report).toContain("Unsure, not learned (no video showed them, so these are normal's own numbers, not yours): pauses kept at cuts, punch-in zoom.")
    expect(report).not.toContain('Unsure: none')
  })

  it('past the built-ins, keeps the nearest one\'s ratio of shortest cut pause to padding', () => {
    const minSilenceFor = (pause: number): number | undefined => learnStyle('mine', [video({ cutPauses: [pause] })]).preset.cut?.minSilence

    // punchy cuts from 5 x its padding, calm from 3.75 x
    expect([0.06, 0.8].map(minSilenceFor)).toEqual([0.15, 1.5])
  })

  it('names each video it skipped and why, in plain words', () => {
    const { report } = learnStyle('mine', [video({ name: 'a.mp4' })], [{ name: 'gone.mp4', reason: 'a link to a file that is not there' }, { name: 'broken.mp4', reason: 'not a video I can read' }])

    expect(report).toContain('Skipped: gone.mp4 (a link to a file that is not there), broken.mp4 (not a video I can read).')
  })
})

/** Landscape captions as the brand kit draws them: 72 px on a 1080-high frame, at 83%, 3 words, ink on cream; unless overridden. */
const captions = (overrides: Partial<CaptionsSeen> = {}): CaptionsSeen => ({
  layout: 'landscape', centerY: 0.83, size: 72 / 1080, box: { r: 247, g: 240, b: 225 }, text: { r: 27, g: 31, b: 46 }, wordsPerLine: 3, ...overrides,
})

describe('learnStyle captions', () => {
  it('learns the caption colours and the landscape layout, in a preset the editor reads; the spoken word takes the text colour', () => {
    const { preset } = learnStyle('mine', [video({ captions: captions({ centerY: 0.7, box: { r: 30, g: 30, b: 36 }, text: { r: 255, g: 255, b: 255 } }) })])

    expect(preset.caption).toEqual({ colours: { pill: '#1E1E24', ink: '#FFFFFF', active: '#FFFFFF' }, landscape: { sizePx: 72, centerY: 0.7, limits: { maxWords: 3 } } })
    expect(parseStyle(JSON.stringify(preset), 'style.json').caption.landscape).toMatchObject({ sizePx: 72, centerY: 0.7, limits: { maxWords: 3 } })
  })
  it('says in plain words what the captions look like, and what it did not learn', () => {
    const { report } = learnStyle('mine', [video({ captions: captions() })])

    expect(report).toContain('- Captions: 3 words at a time, 83% down the screen, dark text on a cream box; text 72 px on a 1080-high frame.')
    expect(report).toContain("- Captions, not learned (unsure): the spoken word's colour (set to the text colour, so it stays readable), the bar under it and the longest line in letters come from normal.")
  })
  it('says no captions were seen, and keeps the caption look out of the preset', () => {
    const { preset, report } = learnStyle('mine', [video()])

    expect(preset.caption).toBeUndefined()
    expect(report).toContain('- Captions: none seen, so the caption look comes from normal (unsure, not learned). Captions without a box around the words are not read yet.')
  })
  it('learns the Shorts layout from portrait videos, and says when only some videos showed captions', () => {
    const shorts = captions({ layout: 'shorts', centerY: 0.55, size: 96 / 1920, wordsPerLine: 2 })
    const { preset, report } = learnStyle('mine', [video({ name: 'a.mp4', captions: shorts }), video({ name: 'b.mp4' })])

    expect(preset.caption).toEqual({ colours: { pill: '#F7F0E1', ink: '#1B1F2E', active: '#1B1F2E' }, shorts: { sizePx: 96, centerY: 0.55, limits: { maxWords: 2 } } })
    expect(report).toContain('- Shorts captions (seen in 1 of 2 videos): 2 words at a time, 55% down the screen, dark text on a cream box; text 96 px on a 1920-high frame.')
  })
  it('marks the caption height and size unsure when the videos disagree', () => {
    const { report } = learnStyle('mine', [video({ captions: captions({ centerY: 0.6, size: 50 / 1080 }) }), video({ captions: captions({ centerY: 0.9, size: 90 / 1080 }) })])

    expect(report).toContain('Unsure (the videos disagree by more than 25%): caption height (60% to 90%), caption size (50 px to 90 px).')
  })
})

describe('learnStyle captions one video reads oddly', () => {
  it('marks size and words unsure when most of a video\'s captions are two lines', () => {
    const { report } = learnStyle('mine', [video({ name: 'theirs.mp4', captions: captions({ doubts: ['two lines'] }) })])

    expect(report).toContain('Unsure in theirs.mp4: caption size and words at a time (most captions in theirs.mp4 are two lines; your edits show one line).')
    expect(report).not.toContain('Unsure: none')
  })
  it('marks the caption height unsure when a video\'s captions sit above the middle of the screen', () => {
    const { preset, report } = learnStyle('mine', [video({ name: 'theirs.mp4', captions: captions({ centerY: 0.09, doubts: ['unusual position'] }) })])

    expect(preset.caption?.landscape?.centerY).toBe(0.09)
    expect(report).toContain('Unsure in theirs.mp4: caption height (unusual position: 9% down, above the middle of the screen).')
  })
  it('marks a low-confidence reading of one video unsure, saying why', () => {
    const { report } = learnStyle('mine', [video({ name: 'theirs.mp4', captions: captions({ doubts: ['unsteady band', 'uneven size'] }) })])

    expect(report).toContain('Unsure in theirs.mp4: caption look (low confidence: the box was often away from where captions sit), caption size (low confidence: the letters changed size a lot).')
  })
})

describe('learnStyle spoken word', () => {
  it('says plainly that the spoken word will not be highlighted in edits made with captions it learned', () => {
    const { report } = learnStyle('mine', [video({ captions: captions() })])

    expect(report).toContain('The spoken word will not be highlighted in your edits; its colour was not learned.')
  })
})

describe('learnStyle titles', () => {
  it('says which videos showed titles, which are not read as captions', () => {
    const { preset, report } = learnStyle('mine', [video({ name: 'theirs.mp4', titles: true }), video({ name: 'other.mp4' })])

    expect(preset.caption).toBeUndefined()
    expect(report).toContain('Titles seen in theirs.mp4 (text that stays more than 3 s is a title, not a caption).')
  })
})

describe('learnStyle past the editor\'s limits', () => {
  it('clamps a pause the editor cannot take (12 s kept) to its limits, in a preset it reads, and says so', () => {
    const { preset, report } = learnStyle('mine', [video({ cutPauses: [12, 12, 12] })])

    const style = parseStyle(JSON.stringify(preset), 'style.json')
    expect(style.cut).toMatchObject({ padding: 2, minSilence: 10 })
    expect(report).toContain('clamped to the editor\'s limit')
  })

  it('refuses to give a preset the editor would refuse (a measure that is not a number), instead of one that breaks edit later', () => {
    expect(() => learnStyle('mine', [video({ cutPauses: [Number.NaN] })])).toThrow(/would refuse/)
  })
})

describe('learnStyle with no zoom seen', () => {
  it('says "Punch-in zoom at cuts: none" when the videos cut without ever punching in', () => {
    const { report } = learnStyle('mine', [video({ cutPauses: [0.4], shotChanges: 10, absent: ['zoom'] })])

    expect(report).toContain('- Punch-in zoom at cuts: none (the videos cut without zooming in).')
  })
})

describe('learnStyle preset with no zoom seen', () => {
  it('writes a preset with no punch-in (strength 1), not the built-in\'s zoom', () => {
    const { preset } = learnStyle('mine', [video({ cutPauses: [0.4], shotChanges: 10, absent: ['zoom'] })])

    expect(parseStyle(JSON.stringify(preset), 'style.json').zoom.strength).toBe(1)
  })

  it('has the report say "Punch-in zoom at cuts: none" for the same preset that has strength 1', () => {
    const { preset, report } = learnStyle('mine', [video({ cutPauses: [0.4], shotChanges: 10, absent: ['zoom'] })])

    expect(parseStyle(JSON.stringify(preset), 'style.json').zoom.strength).toBe(1)
    expect(report).toContain('- Punch-in zoom at cuts: none')
  })
})

describe('learnStyle spread', () => {
  it('shows the lowest and highest value across the videos for every number, not only the unsure ones', () => {
    const { report } = learnStyle('mine', [
      video({ name: 'a.mp4', cutPauses: [0.38], shotChanges: 30, punches: [1.12], words: 150, lufs: -14 }),
      video({ name: 'b.mp4', cutPauses: [0.4], shotChanges: 29, punches: [1.12], words: 160, lufs: -15 }),
    ])

    expect(report).toContain('Across the videos (lowest to highest): pauses kept at cuts 0.38 s to 0.4 s, punch-in zoom 1.12 to 1.12, time between cuts 2 s to 2.07 s, words a minute 150 to 160, loudness -15 LUFS to -14 LUFS.')
  })
})

describe('learnStyle words at a time', () => {
  it('marks the words at a time unsure when the videos disagree', () => {
    const { report } = learnStyle('mine', [video({ captions: captions({ wordsPerLine: 2 }) }), video({ captions: captions({ wordsPerLine: 5 }) })])

    expect(report).toContain('Unsure (the videos disagree by more than 25%): caption words at a time (2 to 5).')
  })
})

describe('learnStyle reference numbers', () => {
  it('keeps the pace, time between cuts, loudness and words at a time it measured in the preset, for compare', () => {
    const { preset } = learnStyle('mine', [video({ seconds: 60, shotChanges: 30, words: 150, lufs: -14.2, captions: captions({ wordsPerLine: 3 }) })])

    expect(parseStyle(JSON.stringify(preset), 'style.json').reference).toEqual({ cutEvery: 2, pace: 150, loudness: -14.2, landscapeWordsPerLine: 3 })
  })
})

describe('learnStyle picture look', () => {
  it('records the picture look (brightness, contrast, saturation, warmth) in the report, the median across the videos', () => {
    const { report } = learnStyle('mine', [
      video({ name: 'a.mp4', look: { brightness: 0.5, contrast: 0.7, saturation: 0.3, warmth: 10 } }),
      video({ name: 'b.mp4', look: { brightness: 0.6, contrast: 0.8, saturation: 0.2, warmth: 6 } }),
      video({ name: 'c.mp4', look: { brightness: 0.4, contrast: 0.6, saturation: 0.25, warmth: 8 } }),
    ])

    expect(report).toContain('- Picture look: brightness 50%, contrast 70%, saturation 25%, warmth +8 (warm). In this report only: the editor has no colour grade step yet.')
  })
})

describe('learnStyle from videos seen with no captions', () => {
  it('writes a preset with no captions (not the built-in\'s caption look) that the editor reads as one', () => {
    const { preset } = learnStyle('mine', [video({ cutPauses: [0.4], shotChanges: 10, absent: ['captions'] })])

    expect(parseStyle(JSON.stringify(preset), 'style.json').noCaptions).toBe(true)
  })
})

describe('learnStyle report from videos seen with no captions', () => {
  it('says "Captions: none", not that the caption look comes from the built-in', () => {
    const { report } = learnStyle('mine', [video({ cutPauses: [0.4], shotChanges: 10, absent: ['captions'] })])

    expect(report).toContain('- Captions: none (the videos show no captions, so your edits get none).')
  })
})

describe('learnStyle from mixed references', () => {
  it('takes the punch-in only from the videos that punch in, when most do (no median with the ones that do not)', () => {
    const { preset } = learnStyle('mine', [
      video({ name: 'a.mp4', cutPauses: [0.4], shotChanges: 10, punches: [1.2] }),
      video({ name: 'b.mp4', cutPauses: [0.4], shotChanges: 10, punches: [1.3] }),
      video({ name: 'c.mp4', cutPauses: [0.4], shotChanges: 10, absent: ['zoom'] }),
    ])

    expect(preset.zoom?.strength).toBe(1.25)
  })

  it('says how many of the videos punch in, when only some do', () => {
    const { report } = learnStyle('mine', [
      video({ name: 'a.mp4', cutPauses: [0.4], shotChanges: 10, punches: [1.2] }),
      video({ name: 'b.mp4', cutPauses: [0.4], shotChanges: 10, punches: [1.3] }),
      video({ name: 'c.mp4', cutPauses: [0.4], shotChanges: 10, absent: ['zoom'] }),
    ])

    expect(report).toContain('- Punch-in zoom at cuts: 1.25 (25% closer; seen in 2 of 3 videos).')
  })

  it('learns no punch-in when most videos cut without one, and says how many', () => {
    const { preset, report } = learnStyle('mine', [
      video({ name: 'a.mp4', cutPauses: [0.4], shotChanges: 10, punches: [1.2] }),
      video({ name: 'b.mp4', cutPauses: [0.4], shotChanges: 10, absent: ['zoom'] }),
      video({ name: 'c.mp4', cutPauses: [0.4], shotChanges: 10, absent: ['zoom'] }),
    ])

    expect(preset.zoom?.strength).toBe(1)
    expect(report).toContain('- Punch-in zoom at cuts: none (2 of 3 videos cut without zooming in).')
  })

  it('learns no captions when most videos show none, and says how many', () => {
    const { preset, report } = learnStyle('mine', [
      video({ name: 'a.mp4', captions: captions() }),
      video({ name: 'b.mp4', absent: ['captions'] }),
      video({ name: 'c.mp4', absent: ['captions'] }),
    ])

    expect(parseStyle(JSON.stringify(preset), 'style.json').noCaptions).toBe(true)
    expect(report).toContain('- Captions: none (2 of 3 videos show no captions, so your edits get none).')
  })

  it('keeps the caption look of the videos that caption when most do, saying how many', () => {
    const { preset, report } = learnStyle('mine', [
      video({ name: 'a.mp4', captions: captions() }),
      video({ name: 'b.mp4', captions: captions() }),
      video({ name: 'c.mp4', absent: ['captions'] }),
    ])

    expect(preset.noCaptions).toBeUndefined()
    expect(report).toContain('- Captions (seen in 2 of 3 videos): 3 words at a time, 83% down the screen')
  })
})

describe('learnStyle report when the videos cut without zooming in', () => {
  it('does not call the punch-in unsure or taken from the built-in: the style has none', () => {
    const { report } = learnStyle('mine', [video({ cutPauses: [0.4], shotChanges: 10, absent: ['zoom'] })])

    expect(report).not.toMatch(/not learned.*punch-in zoom/)
  })
})
