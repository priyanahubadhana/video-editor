import type { CaptionDoubt, CaptionsSeen, Rgb } from './caption-frames.ts'
import { MAX_ZOOM_STRENGTH } from './zoom-plan.ts'
import { CUT_LIMITS, DEFAULT_STYLE, STYLES, STYLE_PRESET_VERSION, parseStyle, type CutNumbers, type Style } from './style.ts'
import { UserError } from './user-error.ts'

/** What was measured in one reference video. A number that could not be seen (no audio, no cuts) is absent. Times in seconds. */
export interface VideoMeasures {
  /** The file name, for the report. */
  readonly name: string
  readonly seconds: number
  /** The length of each pause kept at a cut (a shot change inside a silence). */
  readonly cutPauses: readonly number[]
  /** How many shot changes the picture has. */
  readonly shotChanges: number
  /** How much closer each punch-in at a shot change was (1.12 = 12% closer). */
  readonly punches: readonly number[]
  /** Spoken words heard (fillers left out); absent when there is no audio. */
  readonly words?: number
  /** Integrated loudness, LUFS; absent when there is no audio. */
  readonly lufs?: number
  /** The caption look; absent when no captions were seen. */
  readonly captions?: CaptionsSeen
  /** Boxed text that stayed on screen too long to be captions (chapter titles) was seen. */
  readonly titles?: boolean
  /** What the video was looked at for and seen not to have: no captions in its frames, or cuts with no punch-in at any; absent when it was not looked for. */
  readonly absent?: readonly Absence[]
}

/** Something a video can be seen not to have, which is not the same as not measured. */
export type Absence = 'captions' | 'zoom'

/** A reference video that was left out, and why, in plain words. */
export interface SkippedVideo { readonly name: string; readonly reason: string }

/** A style preset as `parseStyle` reads it: only the fields that were learned; the rest come from `extends`. */
export interface LearnedPreset {
  readonly id: string
  readonly version: number
  readonly extends: string
  readonly cut?: { readonly minSilence: number; readonly padding: number }
  readonly zoom?: { readonly strength: number }
  readonly caption?: LearnedCaption
}

/** A caption layout as learned: where the caption sits, its text size on the layout's own frame (1080 high landscape, 1920 high Shorts) and its words at a time. */
export interface LearnedLayout { readonly sizePx: number; readonly centerY: number; readonly limits: { readonly maxWords: number } }

/** The caption look as learned: the colours (the spoken word takes the text colour) and each layout that was seen. */
export interface LearnedCaption {
  readonly colours: { readonly pill: string; readonly ink: string; readonly active: string }
  readonly landscape?: LearnedLayout
  readonly shorts?: LearnedLayout
}

/** A learned style: the preset to save as JSON, and the plain-words report card. */
export interface LearnedStyle { readonly preset: LearnedPreset; readonly report: string }

/** One number learned across the videos: each video's own value (videos that did not show it left out) and their median. */
interface Learned { readonly perVideo: readonly number[]; readonly value: number }

/** Videos that disagree by more than this share of the median (highest minus lowest) make a number unsure. */
export const UNSURE_SPREAD = 0.25

const isUnsure = ({ perVideo, value }: Learned): boolean => (Math.max(...perVideo) - Math.min(...perVideo)) / Math.abs(value) > UNSURE_SPREAD

/** Each video's value (its median when it gives many), then the median across videos; undefined when no video showed it. */
function learn(videos: readonly VideoMeasures[], read: (video: VideoMeasures) => number | undefined): Learned | undefined {
  const perVideo = videos.map(read).filter(isNumber)
  const value = median(perVideo)
  return value === undefined ? undefined : { perVideo, value }
}

/** Turns the measures of the reference videos into a preset and a report. Pure. */
export function learnStyle(id: string, videos: readonly VideoMeasures[], skipped: readonly SkippedVideo[] = []): LearnedStyle {
  const pause = learn(videos, (video) => median(video.cutPauses))
  // how much closer (0.12 for 1.12), so videos are compared on the zoom itself, not on the strength number around 1
  const punch = learn(videos, (video) => { const strength = median(video.punches); return strength === undefined ? undefined : strength - 1 })
  const cutEvery = learn(videos, (video) => (video.shotChanges > 0 ? video.seconds / video.shotChanges : undefined))
  const pace = learn(videos, (video) => (video.words === undefined ? undefined : video.words / (video.seconds / 60)))
  const lufs = learn(videos, (video) => video.lufs)

  const caption = learnCaption(videos)
  const cut = pause === undefined ? undefined : learnedCut(pause.value)
  const strength = punch === undefined ? undefined : round(Math.min(MAX_ZOOM_STRENGTH, Math.max(1, 1 + punch.value)))
  const base = cut === undefined ? DEFAULT_STYLE : closestInPace(cut.padding)
  const preset: LearnedPreset = {
    id, version: STYLE_PRESET_VERSION, extends: base.id,
    ...(cut === undefined ? {} : { cut: { minSilence: cut.minSilence, padding: cut.padding } }),
    ...(strength === undefined ? {} : { zoom: { strength } }),
    ...(caption === undefined ? {} : { caption }),
  }
  assertReadable(preset)

  const names = videos.map((video) => video.name)
  const lines = [
    `# Learned style: ${id}`,
    '',
    `Learned from ${videos.length} ${videos.length === 1 ? 'video' : 'videos'}: ${names.join(', ')}.`,
    ...(videos.length === 1 ? ['Learned from one video only: treat these numbers as a first guess.'] : []),
    ...(skipped.length === 0 ? [] : [`Skipped: ${skipped.map(({ name, reason }) => `${name} (${reason})`).join(', ')}.`]),
    '',
    cut === undefined || pause === undefined
      ? `- Pauses kept at cuts: not seen (no pause at a cut), so the cut comes from ${base.id}.`
      : `- Pauses kept at cuts: about ${seconds(pause.value)}, so padding ${seconds(cut.padding)}; pauses from ${seconds(cut.minSilence)} are cut${cut.clamped ? ' (clamped to the editor\'s limit)' : ''}. That one is estimated from the kept pause, not measured: a finished video no longer has the pauses that were cut.`,
    cutEvery === undefined ? '- Cuts: none seen.' : `- A cut every ${cutEvery.value.toFixed(1)} s (${Math.round(60 / cutEvery.value)} a minute).`,
    strength === undefined
      ? `- Punch-in zoom at cuts: not seen, so the zoom comes from ${base.id}.`
      : `- Punch-in zoom at cuts: ${strength} (${Math.round((strength - 1) * 100)}% closer).`,
    pace === undefined ? '- Speech: not heard.' : `- Speech: about ${Math.round(pace.value)} words a minute.`,
    lufs === undefined ? '- Loudness: not measured (no sound).' : `- Loudness: about ${Math.round(lufs.value)} LUFS (in this report only: the editor has no voice setting yet).`,
    ...captionLines(caption, videos, base.id),
    ...titleLines(videos),
    `- Built on: ${base.id}, the closest built-in style in pace.`,
    '',
    ...unsureLines(base.id, [
      ['pauses kept at cuts', pause, seconds],
      ['time between cuts', cutEvery, seconds],
      ['punch-in zoom', punch, (value) => String(round(1 + value))],
      ['words a minute', pace, (value) => String(Math.round(value))],
      ['loudness', lufs, (value) => `${Math.round(value)} LUFS`],
      ...(['landscape', 'shorts'] as const).flatMap((which) => {
        const name = which === 'shorts' ? 'Shorts caption' : 'caption'
        const read = (field: 'centerY' | 'size') => (video: VideoMeasures): number | undefined => (video.captions?.layout === which ? video.captions[field] : undefined)
        return [
          [`${name} height`, learn(videos, read('centerY')), (value: number) => `${Math.round(value * 100)}%`],
          [`${name} size`, learn(videos, read('size')), (value: number) => `${Math.round(value * LAYOUT_HEIGHT[which])} px`],
        ] as const
      }),
    ], [['pauses kept at cuts', pause], ['punch-in zoom', punch]], videos.flatMap(doubtLine)),
    '',
  ]
  return { preset, report: lines.join('\n') }
}

/**
 * The report's last lines: each number the videos disagree on, with their lowest and highest values; and each preset number no video showed,
 * which the preset takes from the built-in style `base` (never shown as learned).
 */
function unsureLines(
  base: string,
  numbers: readonly (readonly [string, Learned | undefined, (value: number) => string])[],
  presetNumbers: readonly (readonly [string, Learned | undefined])[],
  oddVideos: readonly string[],
): string[] {
  const unsure = numbers.flatMap(([label, learned, show]) => (learned !== undefined && isUnsure(learned)
    ? [`${label} (${show(Math.min(...learned.perVideo))} to ${show(Math.max(...learned.perVideo))})`]
    : []))
  const unseen = presetNumbers.flatMap(([label, learned]) => (learned === undefined ? [label] : []))
  return [
    ...(unsure.length === 0 ? [] : [`Unsure (the videos disagree by more than ${UNSURE_SPREAD * 100}%): ${unsure.join(', ')}.`]),
    ...(unseen.length === 0 ? [] : [`Unsure, not learned (no video showed them, so these are ${base}'s own numbers, not yours): ${unseen.join(', ')}.`]),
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

/** The frame height each caption layout's sizes are given on. */
const LAYOUT_HEIGHT = { landscape: 1080, shorts: 1920 } as const

/** The caption look across the videos that showed captions: medians of their colours, and of each layout's numbers; undefined when none did. */
function learnCaption(videos: readonly VideoMeasures[]): LearnedCaption | undefined {
  const seen = videos.flatMap((video) => (video.captions === undefined ? [] : [video.captions]))
  if (seen.length === 0) return undefined
  const colour = (read: (captions: CaptionsSeen) => Rgb): string => hex({ r: middle(seen.map((c) => read(c).r)), g: middle(seen.map((c) => read(c).g)), b: middle(seen.map((c) => read(c).b)) })
  const ink = colour((c) => c.text)
  const layout = (which: CaptionsSeen['layout']): LearnedLayout | undefined => {
    const shown = seen.filter((c) => c.layout === which)
    if (shown.length === 0) return undefined
    return {
      sizePx: Math.min(400, Math.max(8, Math.round(middle(shown.map((c) => c.size)) * LAYOUT_HEIGHT[which]))),
      centerY: Math.min(1, Math.max(0.01, round(middle(shown.map((c) => c.centerY))))),
      limits: { maxWords: Math.min(10, Math.max(1, Math.round(middle(shown.map((c) => c.wordsPerLine))))) },
    }
  }
  const landscape = layout('landscape')
  const shorts = layout('shorts')
  return {
    colours: { pill: colour((c) => c.box), ink, active: ink },
    ...(landscape === undefined ? {} : { landscape }),
    ...(shorts === undefined ? {} : { shorts }),
  }
}

/** The report's caption lines: what each layout looks like in plain words, and what was not learned. */
function captionLines(caption: LearnedCaption | undefined, videos: readonly VideoMeasures[], base: string): string[] {
  if (caption === undefined) return [`- Captions: none seen, so the caption look comes from ${base} (unsure, not learned). Captions without a box around the words are not read yet.`]
  const { pill, ink } = caption.colours
  const look = (layout: LearnedLayout, frameHeight: number): string => {
    const words = layout.limits.maxWords
    return `${words} ${words === 1 ? 'word' : 'words'} at a time, ${Math.round(layout.centerY * 100)}% down the screen, ${colourName(ink)} text on a ${colourName(pill)} box; text ${layout.sizePx} px on a ${frameHeight}-high frame.`
  }
  const seenIn = (which: CaptionsSeen['layout']): string => {
    const count = videos.filter((video) => video.captions?.layout === which).length
    return count === videos.length ? '' : ` (seen in ${count} of ${videos.length} videos)`
  }
  return [
    ...(caption.landscape === undefined ? [] : [`- Captions${seenIn('landscape')}: ${look(caption.landscape, LAYOUT_HEIGHT.landscape)}`]),
    ...(caption.shorts === undefined ? [] : [`- Shorts captions${seenIn('shorts')}: ${look(caption.shorts, LAYOUT_HEIGHT.shorts)}`]),
    `- Captions, not learned (unsure): the spoken word's colour (set to the text colour, so it stays readable), the bar under it and the longest line in letters come from ${base}.`,
    '- The spoken word will not be highlighted in your edits; its colour was not learned.',
  ]
}

/** The report line naming the videos that showed titles; none when none did. */
function titleLines(videos: readonly VideoMeasures[]): string[] {
  const names = videos.filter((video) => video.titles === true).map((video) => video.name)
  return names.length === 0 ? [] : [`- Titles seen in ${names.join(', ')} (text that stays more than 3 s is a title, not a caption).`]
}

/** A colour's plain name, for the report: white, cream, dark, grey, or a hue (dark or light when it is). */
function colourName(colour: string): string {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16))
  const high = Math.max(r, g, b)
  const low = Math.min(r, g, b)
  const light = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  if (light > 0.8 && high - low < 50 && r - b >= 12) return 'cream'
  if (high - low < 30) return light > 0.85 ? 'white' : light < 0.25 ? 'dark' : 'grey'
  const hue = high === r ? (60 * ((g - b) / (high - low)) + 360) % 360 : high === g ? 60 * ((b - r) / (high - low)) + 120 : 60 * ((r - g) / (high - low)) + 240
  const name = [[15, 'red'], [45, 'orange'], [70, 'yellow'], [170, 'green'], [200, 'teal'], [260, 'blue'], [300, 'purple'], [345, 'pink'], [360, 'red']] as const
  const found = name.find(([limit]) => hue < limit)?.[1] ?? 'red'
  return light < 0.3 ? `dark ${found}` : light > 0.8 ? `light ${found}` : found
}

/** A colour as #RRGGBB. */
const hex = ({ r, g, b }: Rgb): string => `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0').toUpperCase()).join('')}`

/** The median of values that are there (callers pass at least one). */
const middle = (values: readonly number[]): number => median(values) ?? 0

/** Seconds as a person reads them: 0.12 s, 0.4 s. */
const seconds = (value: number): string => `${round(value)} s`

/** The cut numbers for a typical kept pause: half of it as padding, the shortest cut pause from the built-ins; both kept inside what a preset may hold (`clamped` when either had to be). */
function learnedCut(pause: number): { readonly minSilence: number; readonly padding: number; readonly clamped: boolean } {
  const wanted = { minSilence: round(minSilenceFor(pause / 2)), padding: round(pause / 2) }
  const padding = Math.min(CUT_LIMITS.padding.max, Math.max(CUT_LIMITS.padding.min, wanted.padding))
  // above the limit's floor by one hundredth: the smallest step a preset shows
  const minSilence = Math.min(CUT_LIMITS.minSilence.max, Math.max(CUT_LIMITS.minSilence.above + 0.01, wanted.minSilence))
  return { minSilence, padding, clamped: minSilence !== wanted.minSilence || padding !== wanted.padding }
}

/** Throws (a plain Error: a fault in learning, not in the owner's input) when `edit --style` would refuse the preset, so a broken one is never written. */
function assertReadable(preset: LearnedPreset): void {
  try { parseStyle(JSON.stringify(preset), `${preset.id}.style.json`) } catch (error) {
    if (!(error instanceof UserError)) throw error
    throw new Error(`learn made a preset the editor would refuse, so nothing was written: ${error.message}`)
  }
}

/** The built-ins' cut numbers, by padding. */
const BUILT_IN_CUTS: readonly CutNumbers[] = [...STYLES.values()].map((style) => style.cut).sort((a, b) => a.padding - b.padding)

/**
 * The shortest pause to cut, for a padding. A finished video never shows the pauses that were cut, so this follows the built-in styles:
 * on the straight line between the two built-ins whose paddings lie either side, and past the end ones at the end one's ratio.
 */
function minSilenceFor(padding: number): number {
  const first = BUILT_IN_CUTS[0]
  const last = BUILT_IN_CUTS[BUILT_IN_CUTS.length - 1]
  if (first === undefined || last === undefined) throw new Error('There are no built-in styles')
  if (padding <= first.padding) return padding * (first.minSilence / first.padding)
  if (padding >= last.padding) return padding * (last.minSilence / last.padding)
  const above = BUILT_IN_CUTS.findIndex((cut) => cut.padding >= padding)
  const low = BUILT_IN_CUTS[above - 1] ?? first
  const high = BUILT_IN_CUTS[above] ?? last
  return low.minSilence + ((padding - low.padding) / (high.padding - low.padding)) * (high.minSilence - low.minSilence)
}

/** The built-in style whose padding is nearest, by ratio (0.08 is nearer 0.06 than 0.12). */
function closestInPace(padding: number): Style {
  const distance = (style: Style): number => Math.abs(Math.log(padding / style.cut.padding))
  return [...STYLES.values()].reduce((best, style) => (distance(style) < distance(best) ? style : best))
}

const isNumber = (value: number | undefined): value is number => value !== undefined

/** The middle value (the mean of the two middle ones for an even count); undefined for none. */
function median(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
}

/** Two decimals: what a preset needs, and what a person reads. */
const round = (value: number): number => Math.round(value * 100) / 100
