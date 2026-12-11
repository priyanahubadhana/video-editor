import { describe, expect, it } from 'vitest'
import { UserError } from './user-error.ts'
import { SAMPLE_STYLE, sampleStyleText } from '../testing/sample-style.ts'
import { CALM_STYLE, NORMAL_STYLE, parseStyle, PUNCHY_STYLE, STYLES } from './style.ts'

describe('parseStyle', () => {
  it('reads a preset file into a Style: cut numbers, zoom strength, caption look and the channel words', () => {
    expect(parseStyle(sampleStyleText(), 'warm.json')).toEqual(SAMPLE_STYLE)
  })
})

describe('parseStyle of a partial preset', () => {
  it('fills every field a preset leaves out from the normal style, so a one-number preset works', () => {
    expect(parseStyle('{ "id": "mine", "version": 1, "zoom": { "strength": 1.2 } }', 'mine.json')).toEqual({ ...NORMAL_STYLE, id: 'mine', zoom: { strength: 1.2 } })
  })

  it('starts from the built-in style named in extends, and merges inside a section field by field', () => {
    const preset = '{ "id": "mine", "version": 1, "extends": "punchy", "caption": { "colours": { "ink": "#000000" }, "shorts": { "limits": { "maxWords": 3 } } } }'

    expect(parseStyle(preset, 'mine.json')).toEqual({
      ...PUNCHY_STYLE, id: 'mine',
      caption: {
        ...PUNCHY_STYLE.caption,
        colours: { ...PUNCHY_STYLE.caption.colours, ink: '#000000' },
        shorts: { ...PUNCHY_STYLE.caption.shorts, limits: { ...PUNCHY_STYLE.caption.shorts.limits, maxWords: 3 } },
      },
    })
  })
})

describe('parseStyle and the built-in styles', () => {
  it('reads each built-in style back unchanged from its own JSON under a new id, so a preset can start as a copy of one', () => {
    for (const style of STYLES.values()) expect(parseStyle(JSON.stringify({ ...style, id: `my-${style.id}`, version: 1 }), `my-${style.id}.json`)).toEqual({ ...style, id: `my-${style.id}` })
  })
})

describe('parseStyle refusals', () => {
  /** The sample preset with the field at `path` (dots between keys) set to `value`, or removed when `value` is undefined. */
  const sampleWith = (path: string, value: unknown): string => {
    const preset: unknown = JSON.parse(sampleStyleText())
    const keys = path.split('.')
    const last = keys.pop() ?? ''
    const holder = keys.reduce<unknown>((at, key) => (at as Record<string, unknown>)[key], preset) as Record<string, unknown>
    if (value === undefined) delete holder[last]
    else holder[last] = value
    return JSON.stringify(preset)
  }

  it.each([
    ['a preset of a version this editor does not know', sampleWith('version', 2), 'warm.json: version 2 is not one this editor reads (it reads version 1)'],
    ['a preset that does not say its version', '{ "id": "mine", "zoom": { "strength": 1.2 } }', 'warm.json: version is missing; add "version": 1'],
    ['text that is not JSON', '{ "id": ', 'warm.json: the file is not valid JSON'],
    ['a list instead of an object', '[]', 'warm.json: the preset must be an object'],
    ['a missing id (sections may be left out; the id may not)', sampleWith('id', undefined), 'warm.json: id is missing'],
    ['a misspelt field (never silently defaulted)', sampleWith('cut.paddding', 0.15), 'warm.json: cut.paddding is not a style field'],
    ['an id with spaces or capitals', sampleWith('id', 'My Style'), 'warm.json: id must be a short name'],
    ['an id that is a built-in style\'s name (the cut list could not tell them apart)', sampleWith('id', 'punchy'), 'warm.json: id must not be calm, normal or punchy'],
    ['a built-in style\'s name in capitals', sampleWith('id', 'Normal'), 'warm.json: id must not be calm, normal or punchy'],
    ['a noise floor above 0 dB', sampleWith('cut.noiseDb', 3), 'warm.json: cut.noiseDb must be a number from -90 to 0'],
    ['a zero minimum silence', sampleWith('cut.minSilence', 0), 'warm.json: cut.minSilence must be a number above 0'],
    ['a number written as text', sampleWith('cut.padding', '0.1'), 'warm.json: cut.padding must be a number from 0 to 2'],
    ['a zoom past the softness limit', sampleWith('zoom.strength', 1.5), 'warm.json: zoom.strength must be a number from 1 to 1.3'],
    ['a colour by name', sampleWith('caption.colours.ink', 'black'), 'warm.json: caption.colours.ink must be a colour like #1B1F2E'],
    ['a fractional word limit', sampleWith('caption.shorts.limits.maxWords', 2.5), 'warm.json: caption.shorts.limits.maxWords must be a whole number from 1 to 10'],
    ['a caption below the picture', sampleWith('caption.landscape.centerY', 1.2), 'warm.json: caption.landscape.centerY must be a number above 0, up to 1'],
    ['wraps as text', sampleWith('caption.landscape.wraps', 'no'), 'warm.json: caption.landscape.wraps must be true or false'],
    ['no channel words', sampleWith('terms', []), 'warm.json: terms must be a list of 1 to 100'],
    ['the same channel word twice, in other case and Unicode form', sampleWith('terms', ['Café', 'AI', 'CAFE\u0301']), 'warm.json: terms[2] repeats terms[0]'],
    ['a channel word with an invisible or direction-control character', sampleWith('terms', ['AI', 'Warm\u200BStudio']), 'warm.json: terms[1] must not hold invisible or direction-control characters'],
    ['a channel word with a right-to-left override', sampleWith('terms', ['AI', '\u202EoidutS']), 'warm.json: terms[1] must not hold invisible or direction-control characters'],
    ['a channel word with a line break (it would reach the Whisper prompt)', sampleWith('terms', ['AI', 'two\nlines']), 'warm.json: terms[1] must be a word or phrase on one line'],
  ])('refuses %s with exit 1, naming the file and the field', (_what, text, message) => {
    let error: unknown
    try { parseStyle(text, 'warm.json') } catch (caught) { error = caught }

    expect(error).toBeInstanceOf(UserError)
    expect((error as UserError).exitCode).toBe(1)
    expect((error as UserError).message).toContain(message)
  })
})

describe('parseStyle of the reference numbers a learned style carries', () => {
  it('reads the reference videos\' pace, time between cuts, loudness and words at a time, for compare', () => {
    const preset = '{ "id": "mine", "version": 1, "reference": { "pace": 150, "cutEvery": 2.1, "loudness": -14, "landscapeWordsPerLine": 3 } }'

    expect(parseStyle(preset, 'mine.json').reference).toEqual({ pace: 150, cutEvery: 2.1, loudness: -14, landscapeWordsPerLine: 3 })
  })
})

describe('parseStyle of a style with no captions', () => {
  it('reads "noCaptions": true as a style that burns no captions, the rest from the built-in it extends', () => {
    expect(parseStyle('{ "id": "mine", "version": 1, "extends": "calm", "noCaptions": true }', 'mine.json')).toEqual({ ...CALM_STYLE, id: 'mine', noCaptions: true })
  })
})

describe('parseStyle refuses a muddled no-captions preset', () => {
  it.each([
    ['noCaptions with a caption look', '{ "id": "mine", "version": 1, "noCaptions": true, "caption": { "colours": { "ink": "#000000" } } }', 'mine.json: caption must be left out when noCaptions is true'],
    ['noCaptions false', '{ "id": "mine", "version": 1, "noCaptions": false }', 'mine.json: noCaptions must be true'],
  ])('refuses %s with exit 1, naming the field', (_what, text, message) => {
    expect(() => parseStyle(text, 'mine.json')).toThrow(message)
  })
})
