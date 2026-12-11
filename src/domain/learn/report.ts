import { BRIGHTNESS, CONTRAST, CUT_EVERY, LAYOUT_HEIGHT, LOUDNESS, MEASURES, PACE, PAUSE, SATURATION, WARMTH, UNSURE_SPREAD, seconds, type Layout, type NumberMeasure } from '../../measure/measures.ts'
import type { SkippedVideo, VideoMeasures } from '../../measure/video-measures.ts'
import type { CaptionDoubt, CaptionsSeen } from '../caption-frames.ts'
import { colourName } from '../colour.ts'
import type { Style } from '../style.ts'
import type { Aggregate, LearnedNumber } from './aggregate.ts'
import { learnedCut } from './learned-cut.ts'
import type { LearnedPreset } from './preset.ts'

/** What the report is written from: the style's name, the videos (and those skipped), what they showed, and the preset made of it on its built-in. */
export interface ReportInput {
  readonly id: string
  readonly videos: readonly VideoMeasures[]
  readonly skipped: readonly SkippedVideo[]
  readonly learned: Aggregate
  readonly preset: LearnedPreset
  readonly base: Style
}

/** The plain-words report card of a learned style. Pure. */
export function learnReport(input: ReportInput): string {
  const { id, videos, skipped, base } = input
  return [
    `# Learned style: ${id}`,
    '',
    `Learned from ${videos.length} ${videos.length === 1 ? 'video' : 'videos'}: ${videos.map((video) => video.name).join(', ')}.`,
    ...(videos.length === 1 ? ['Learned from one video only: treat these numbers as a first guess.'] : []),
    ...(skipped.length === 0 ? [] : [`Skipped: ${skipped.map(({ name, reason }) => `${name} (${reason})`).join(', ')}.`]),
    '',
    ...foundLines(input),
    `- Built on: ${base.id}, the closest built-in style in pace.`,
    ...spreadLines(input),
    '',
    ...unsureLines(input),
    '',
  ].join('\n')
}

/** One line for each thing found: the pace numbers, then the captions and titles. */
function foundLines({ videos, learned, preset, base }: ReportInput): string[] {
  const pause = learned.number(PAUSE)
  const cutEvery = learned.number(CUT_EVERY)
  const strength = preset.zoom?.strength
  const pace = learned.number(PACE)
  const lufs = learned.number(LOUDNESS)
  const cut = pause === undefined ? undefined : learnedCut(pause.value)
  return [
    cut === undefined || pause === undefined
      ? `- Pauses kept at cuts: not seen (no pause at a cut), so the cut comes from ${base.id}.`
      : `- Pauses kept at cuts: about ${seconds(pause.value)}, so padding ${seconds(cut.padding)}; pauses from ${seconds(cut.minSilence)} are cut${cut.clamped ? ' (clamped to the editor\'s limit)' : ''}. That one is estimated from the kept pause, not measured: a finished video no longer has the pauses that were cut.`,
    cutEvery === undefined ? '- Cuts: none seen.' : `- A cut every ${cutEvery.value.toFixed(1)} s (${Math.round(60 / cutEvery.value)} a minute).`,
    strength === undefined ? `- Punch-in zoom at cuts: not seen, so the zoom comes from ${base.id}.`
      : strength === 1 ? `- Punch-in zoom at cuts: none (${noneIn(learned.presence('zoom').without, videos.length, 'cut without zooming in')}).`
        : `- Punch-in zoom at cuts: ${strength} (${Math.round((strength - 1) * 100)}% closer${someOf(learned.presence('zoom').has, videos.length, '; ')}).`,
    pace === undefined ? '- Speech: not heard.' : `- Speech: about ${Math.round(pace.value)} words a minute.`,
    lufs === undefined ? '- Loudness: not measured (no sound).' : `- Loudness: about ${Math.round(lufs.value)} LUFS (in this report only: the editor has no voice setting yet).`,
    ...captionLines(preset, videos, base.id, learned),
    ...titleLines(videos),
    lookLine(learned),
  ]
}

/** "seen in 2 of 3 videos" after `before`, when only some of the videos showed it; nothing when all did. */
const someOf = (count: number, of: number, before: string): string => (count === of ? '' : `${before}seen in ${count} of ${of} videos`)

/** "the videos <did>", or "2 of 3 videos <did>" when only some did. */
const noneIn = (count: number, of: number, did: string): string => (count === of ? `the videos ${did}` : `${count} of ${of} videos ${did}`)

/** A warmth this far from 0 (colour steps, red against blue) reads as warm or cool. */
const TINTED = 5

/** The report line for the picture's look: each number's median across the videos. */
function lookLine(learned: Aggregate): string {
  const [brightness, contrast, saturation, warmth] = [BRIGHTNESS, CONTRAST, SATURATION, WARMTH].map((measure) => {
    const found = learned.number(measure)
    return found === undefined ? undefined : { measure, value: found.value }
  })
  if (brightness === undefined || contrast === undefined || saturation === undefined || warmth === undefined) return '- Picture look: not measured.'
  const tint = warmth.value > TINTED ? 'warm' : warmth.value < -TINTED ? 'cool' : 'neutral'
  const shown = [brightness, contrast, saturation, warmth].map(({ measure, value }) => `${measure.name} ${measure.show(value)}`).join(', ')
  return `- Picture look: ${shown} (${tint}). In this report only: the editor has no colour grade step yet.`
}

const isUnsure = ({ perVideo, value }: LearnedNumber): boolean => (Math.max(...perVideo) - Math.min(...perVideo)) / Math.abs(value) > UNSURE_SPREAD

/** A number as the report's lists show it. */
const showInReport = (measure: NumberMeasure, value: number): string => (measure.showInReport ?? measure.show)(value)

/** Every learned number's lowest and highest value across the videos, so a reader sees how much they agree; none from one video. */
function spreadLines({ videos, learned }: ReportInput): string[] {
  if (videos.length < 2) return []
  const spreads = numberMeasures().flatMap((measure) => {
    const found = learned.number(measure)
    return found === undefined ? [] : [`${measure.name} ${showInReport(measure, Math.min(...found.perVideo))} to ${showInReport(measure, Math.max(...found.perVideo))}`]
  })
  return spreads.length === 0 ? [] : ['', `Across the videos (lowest to highest): ${spreads.join(', ')}.`]
}

const numberMeasures = (): NumberMeasure[] => MEASURES.filter((measure): measure is NumberMeasure => measure.kind === 'number')

/**
 * The report's last lines: each number the videos disagree on, with their lowest and highest values; each preset number no video showed,
 * which the preset takes from the built-in style (never shown as learned); and each video whose caption reading looks odd.
 */
function unsureLines({ videos, learned, base }: ReportInput): string[] {
  const numbers = numberMeasures()
  const unsure = numbers.flatMap((measure) => {
    const found = learned.number(measure)
    return measure.unsure && found !== undefined && isUnsure(found)
      ? [`${measure.name} (${showInReport(measure, Math.min(...found.perVideo))} to ${showInReport(measure, Math.max(...found.perVideo))})`]
      : []
  })
  // a number most videos were seen without (no punch-in) is not unseen: the preset says none
  const lacking = (measure: NumberMeasure): boolean => measure.whenAbsent !== undefined && learned.lacks(measure.whenAbsent.absence)
  const unseen = numbers.flatMap((measure) => (measure.builtInWhenUnseen === true && learned.number(measure) === undefined && !lacking(measure) ? [measure.name] : []))
  const oddVideos = videos.flatMap(doubtLine)
  return [
    ...(unsure.length === 0 ? [] : [`Unsure (the videos disagree by more than ${UNSURE_SPREAD * 100}%): ${unsure.join(', ')}.`]),
    ...(unseen.length === 0 ? [] : [`Unsure, not learned (no video showed them, so these are ${base.id}'s own numbers, not yours): ${unseen.join(', ')}.`]),
    ...oddVideos,
    ...(unsure.length === 0 && unseen.length === 0 && oddVideos.length === 0 ? ['Unsure: none.'] : []),
  ]
}

/** What each doubt about one video's captions makes unsure, and why, in plain words. */
const DOUBT_WORDS: Readonly<Record<CaptionDoubt, (name: string, captions: CaptionsSeen) => string>> = {
  'two lines': (name) => `caption size and words at a time (most captions in ${name} are two lines; your edits show one line)`,
  'unusual position': (_name, { centerY }) => `caption height (unusual position: ${Math.round(centerY * 100)}% down, above the middle of the screen)`,
  'unsteady band': () => 'caption look (low confidence: the box was often away from where captions sit)',
  'uneven size': () => 'caption size (low confidence: the letters changed size a lot)',
}

/** The report line for one video whose caption reading looks odd; none when it does not. */
function doubtLine({ name, captions }: VideoMeasures): string[] {
  const doubts = captions?.doubts ?? []
  return captions === undefined || doubts.length === 0 ? [] : [`Unsure in ${name}: ${doubts.map((doubt) => DOUBT_WORDS[doubt](name, captions)).join(', ')}.`]
}

/** The report's caption lines: what each layout looks like in plain words (read from the preset, rounded as the editor will use it), and what was not learned. */
function captionLines({ caption, noCaptions }: LearnedPreset, videos: readonly VideoMeasures[], base: string, learned: Aggregate): string[] {
  if (noCaptions === true) return [`- Captions: none (${noneIn(learned.presence('captions').without, videos.length, 'show no captions')}, so your edits get none).`]
  if (caption === undefined) return [`- Captions: none seen, so the caption look comes from ${base} (unsure, not learned). Captions without a box around the words are not read yet.`]
  const { pill, ink } = caption.colours
  const look = (layout: Layout): string[] => {
    const learned = caption[layout]
    if (learned === undefined) return []
    const count = videos.filter((video) => video.captions?.layout === layout).length
    const seenIn = count === videos.length ? '' : ` (seen in ${count} of ${videos.length} videos)`
    const words = learned.limits.maxWords
    return [`- ${layout === 'shorts' ? 'Shorts captions' : 'Captions'}${seenIn}: ${words} ${words === 1 ? 'word' : 'words'} at a time, ${Math.round(learned.centerY * 100)}% down the screen, ${colourName(ink)} text on a ${colourName(pill)} box; text ${learned.sizePx} px on a ${LAYOUT_HEIGHT[layout]}-high frame.`]
  }
  return [
    ...look('landscape'),
    ...look('shorts'),
    `- Captions, not learned (unsure): the spoken word's colour (set to the text colour, so it stays readable), the bar under it and the longest line in letters come from ${base}.`,
    '- The spoken word will not be highlighted in your edits; its colour was not learned.',
  ]
}

/** The report line naming the videos that showed titles; none when none did. */
function titleLines(videos: readonly VideoMeasures[]): string[] {
  const names = videos.filter((video) => video.titles === true).map((video) => video.name)
  return names.length === 0 ? [] : [`- Titles seen in ${names.join(', ')} (text that stays more than 3 s is a title, not a caption).`]
}
