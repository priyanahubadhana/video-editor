import { describe, expect, it } from 'vitest'
import type { CaptionsSeen } from './caption-frames.ts'
import type { VideoMeasures } from './learn-style.ts'
import { CALM_STYLE, parseStyle, type Style } from './style.ts'
import { learnStyle } from './learn-style.ts'
import { compare, compareText } from './compare-style.ts'

/** A 30 s video with three cuts and nothing else seen, with the given pauses kept at its cuts. */
const video = (cutPauses: readonly number[]): VideoMeasures => ({ name: 'mine.mp4', seconds: 30, cutPauses, shotChanges: 3, punches: [] })

/** The brand kit's own caption look as seen in a landscape video (box #F7F0E1, text #1B1F2E, 72 px of 1080 high, 83% down, 3 words), with changes. */
const seenCaptions = (changes: Partial<CaptionsSeen> = {}): CaptionsSeen => ({
  layout: 'landscape', centerY: 0.83, size: 72 / 1080, box: { r: 247, g: 240, b: 225 }, text: { r: 27, g: 31, b: 46 }, wordsPerLine: 3, ...changes,
})

describe('compare', () => {
  it('says a video that keeps longer pauses than the style "pauses a bit long"', () => {
    const { rows } = compare(video([0.5, 0.5, 0.5]), CALM_STYLE)

    expect(rows.find((row) => row.what === 'pause kept at a cut')).toMatchObject({ style: '0.4 s', video: '0.5 s', verdict: 'pauses a bit long' })
  })

  it('says "pauses much shorter" for a video that keeps far shorter pauses than the style', () => {
    const { rows } = compare(video([0.12, 0.12, 0.12]), CALM_STYLE)

    expect(rows.find((row) => row.what === 'pause kept at a cut')?.verdict).toBe('pauses much shorter')
  })

  it('says "zoom a bit big" for punch-ins somewhat closer than the style\'s', () => {
    const { rows } = compare({ ...video([0.4]), punches: [1.08, 1.08] }, CALM_STYLE)

    expect(rows.find((row) => row.what === 'punch-in zoom')).toMatchObject({ style: '6% closer', video: '8% closer', verdict: 'zoom a bit big' })
  })

  it('calls no zoom close to a style that has no zoom', () => {
    const { rows } = compare({ ...video([0.4]), punches: [1] }, { ...CALM_STYLE, zoom: { strength: 1 } })

    expect(rows.find((row) => row.what === 'punch-in zoom')).toMatchObject({ verdict: 'close', closeness: 1 })
  })

  it('says "captions higher" for captions sitting above where the style puts them', () => {
    const { rows } = compare({ ...video([0.4]), captions: seenCaptions({ centerY: 0.75 }) }, CALM_STYLE)

    expect(rows.find((row) => row.what === 'caption height')).toMatchObject({ style: '83% down', video: '75% down', verdict: 'captions higher' })
  })

  it('says "captions a bit big" for text larger than the style\'s', () => {
    const { rows } = compare({ ...video([0.4]), captions: seenCaptions({ size: 100 / 1080 }) }, CALM_STYLE)

    expect(rows.find((row) => row.what === 'caption size')).toMatchObject({ style: '72 px', video: '100 px', verdict: 'captions a bit big' })
  })

  it('says the "caption box colour differs" when the box is a different colour from the style\'s', () => {
    const { rows } = compare({ ...video([0.4]), captions: seenCaptions({ box: { r: 27, g: 31, b: 46 } }) }, CALM_STYLE)

    expect(rows.find((row) => row.what === 'caption box colour')).toMatchObject({ style: '#F7F0E1', video: '#1B1F2E', verdict: 'caption box colour differs' })
  })

  it('says the "caption text colour differs" when the text is a different colour from the style\'s', () => {
    const { rows } = compare({ ...video([0.4]), captions: seenCaptions({ text: { r: 255, g: 255, b: 255 } }) }, CALM_STYLE)

    expect(rows.find((row) => row.what === 'caption text colour')).toMatchObject({ style: '#1B1F2E', video: '#FFFFFF', verdict: 'caption text colour differs' })
  })

  it('scores a video that matches the style on every field 100, and each field close', () => {
    const matching: VideoMeasures = { ...video([0.4, 0.4]), punches: [1.06], captions: seenCaptions() }

    const { rows, score } = compare(matching, CALM_STYLE)

    expect(rows.map((row) => row.verdict)).toEqual(['close', 'close', 'close', 'close', 'close', 'close'])
    expect(score).toBe(100)
  })

  it('shows fields that could not be measured as "not seen" and leaves them out of the score', () => {
    const { rows, score } = compare({ ...video([]), punches: [1.06] }, CALM_STYLE)

    expect(rows.map((row) => [row.what, row.video])).toEqual([
      ['pause kept at a cut', 'not seen'], ['punch-in zoom', '6% closer'], ['caption height', 'not seen'], ['caption size', 'not seen'], ['caption box colour', 'not seen'], ['caption text colour', 'not seen'],
    ])
    expect(score).toBe(100)
  })

  it('scores cuts seen without any punch-in ("no zoom") as a difference from a style that zooms', () => {
    const { rows } = compare({ ...video([0.4]), absent: ['zoom'] }, CALM_STYLE)

    expect(rows.find((row) => row.what === 'punch-in zoom')).toMatchObject({ style: '6% closer', video: 'no zoom', verdict: 'add punch-in zooms', closeness: 0 })
  })

  it('scores an edit seen to have no captions as far from a style with captions, not as a match', () => {
    const { rows, score } = compare({ ...video([0.4, 0.4]), punches: [1.06], absent: ['captions'] }, CALM_STYLE)

    expect(rows.filter((row) => row.what.startsWith('caption')).map((row) => [row.video, row.verdict])).toEqual(Array.from({ length: 4 }, () => ['no captions', 'add captions']))
    expect(score).toBe(33)
  })

  it('gives no score when nothing could be measured', () => {
    expect(compare(video([]), CALM_STYLE).score).toBeUndefined()
  })
})

describe('compareText', () => {
  it('prints the score and one aligned line per field', () => {
    const comparison = compare({ ...video([0.5]), punches: [1.06] }, CALM_STYLE)

    expect(compareText('mine.mp4', 'calm', comparison).split('\n')).toEqual([
      'mine.mp4 against calm: 89 out of 100',
      '',
      'What                 Style      This video  Verdict',
      'pause kept at a cut  0.4 s      0.5 s       pauses a bit long',
      'punch-in zoom        6% closer  6% closer   close',
      'caption height       83% down   not seen    not seen',
      'caption size         72 px      not seen    not seen',
      'caption box colour   #F7F0E1    not seen    not seen',
      'caption text colour  #1B1F2E    not seen    not seen',
    ])
  })
})

/** A learned style: calm with the reference videos' own numbers (150 words a minute, a cut every 2 s, -14 LUFS, 3 words at a time). */
const LEARNED: Style = { ...CALM_STYLE, id: 'learned', reference: { pace: 150, cutEvery: 2, loudness: -14, landscapeWordsPerLine: 3 } }

describe('compare against a learned style', () => {
  it('says "speech a bit fast" for a video that speaks faster than the reference videos', () => {
    const { rows } = compare({ ...video([0.4]), words: 90 }, LEARNED)

    expect(rows.find((row) => row.what === 'pace')).toMatchObject({ style: '150 words a minute', video: '180 words a minute', verdict: 'speech a bit fast' })
  })

  it('says "cuts much slower" for a video that cuts far less often than the reference videos', () => {
    const { rows } = compare({ ...video([0.4]), shotChanges: 3 }, LEARNED)

    expect(rows.find((row) => row.what === 'cut rate')).toMatchObject({ style: 'a cut every 2 s', video: 'a cut every 10 s', verdict: 'cuts much slower' })
  })

  it('says "much quieter" for a video far quieter than the reference videos', () => {
    const { rows } = compare({ ...video([0.4]), lufs: -23 }, LEARNED)

    expect(rows.find((row) => row.what === 'loudness')).toMatchObject({ style: '-14 LUFS', video: '-23 LUFS', verdict: 'much quieter' })
  })

  it('says "captions much longer" for captions showing far more words at a time than the reference videos', () => {
    const { rows } = compare({ ...video([0.4]), captions: seenCaptions({ wordsPerLine: 7 }) }, LEARNED)

    expect(rows.find((row) => row.what === 'words per line')).toMatchObject({ style: '3', video: '7', verdict: 'captions much longer' })
  })
})

describe('compare against a style with no captions', () => {
  it('scores a video seen with no captions as a match on every caption row', () => {
    const { rows, score } = compare({ ...video([0.4, 0.4]), punches: [1.06], absent: ['captions'] }, { ...CALM_STYLE, noCaptions: true })

    expect(rows.filter((row) => row.what.startsWith('caption')).map((row) => [row.style, row.video, row.verdict])).toEqual(Array.from({ length: 4 }, () => ['no captions', 'no captions', 'close']))
    expect(score).toBe(100)
  })
})

describe('compare a video with captions not seen against a style with no captions', () => {
  it('says "no captions" in the Style column of every caption row, not the built-in look it does not use', () => {
    const { rows } = compare(video([0.4]), { ...CALM_STYLE, noCaptions: true })

    const captionRows = rows.filter((row) => row.what.startsWith('caption') || row.what === 'words per line')
    expect(captionRows).toHaveLength(4)
    expect(captionRows.map((row) => [row.style, row.video])).toEqual(Array.from({ length: 4 }, () => ['no captions', 'not seen']))
  })
})

describe('compare a video with no captions against the style learned from it', () => {
  it('scores at least 95: every row the video shows, captions none included, is close', () => {
    const plain: VideoMeasures = { name: 'plain.mp4', seconds: 60, cutPauses: [0.3, 0.3, 0.3], shotChanges: 20, punches: [1.1, 1.1], words: 150, lufs: -16, absent: ['captions'] }
    const learned = parseStyle(JSON.stringify(learnStyle('plain', [plain]).preset), 'plain.style.json')

    const { score } = compare(plain, learned)

    expect(score).toBeGreaterThanOrEqual(95)
  })
})

describe('compare a video with captions against a style with no captions', () => {
  it('scores every caption row as a difference: the style has no captions, this video has them', () => {
    const { rows } = compare({ ...video([0.4]), captions: seenCaptions() }, { ...CALM_STYLE, noCaptions: true })

    const captionRows = rows.filter((row) => row.what.startsWith('caption') || row.what === 'words per line')
    expect(captionRows.map((row) => row.what)).toEqual(['caption height', 'caption size', 'words per line', 'caption box colour', 'caption text colour'])
    expect(captionRows.map((row) => [row.style, row.verdict, row.closeness])).toEqual(Array.from({ length: 5 }, () => ['no captions', 'the style has no captions; this video has them', 0]))
    expect(captionRows.find((row) => row.what === 'caption height')?.video).toBe('83% down')
  })
})
