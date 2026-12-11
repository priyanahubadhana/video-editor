import { MEASURES, SHOWS, numberIn, readVideo, type ColourMeasure, type NumberMeasure } from '../../measure/measures.ts'
import type { Absence, VideoMeasures } from '../../measure/video-measures.ts'
import { hex, medianColour, type HexColour, type Rgb } from '../colour.ts'
import { median } from '../stats.ts'

/** One number learned across the videos: each video's own value (videos that did not show it left out) and their median. */
export interface LearnedNumber { readonly perVideo: readonly number[]; readonly value: number }

/** Of the videos, how many showed a thing (captions, punch-ins) and how many were seen without it; the rest were not looked at for it. */
export interface Presence { readonly has: number; readonly without: number }

/** What the videos showed, measure by measure: the median (and each video's value) of every number, the channel-by-channel median of every colour, and how many showed what can be absent. */
export interface Aggregate {
  number(measure: NumberMeasure): LearnedNumber | undefined
  colour(measure: ColourMeasure): HexColour | undefined
  presence(absence: Absence): Presence
  /** Whether more of the videos were seen without the thing than with it (a tie keeps it). */
  lacks(absence: Absence): boolean
}

/** The videos' measures read through the measuring table and taken together, measure by measure. Pure. */
export function aggregate(videos: readonly VideoMeasures[]): Aggregate {
  const presence = (absence: Absence): Presence => ({
    has: videos.filter((video) => SHOWS[absence](video)).length,
    without: videos.filter((video) => video.absent?.includes(absence) === true).length,
  })
  const lacks = (absence: Absence): boolean => { const { has, without } = presence(absence); return without > has }
  const numbers = new Map<string, LearnedNumber>()
  const colours = new Map<string, HexColour>()
  for (const measure of MEASURES) {
    const absence = measure.whenAbsent?.absence
    // what most videos lack is not learned at all; what most have is learned only from the videos that have it
    if (absence !== undefined && lacks(absence)) continue
    const readings = videos.flatMap((video) => (absence !== undefined && video.absent?.includes(absence) === true ? [] : [readVideo(video)]))
    if (measure.kind === 'number') {
      const perVideo = readings.flatMap((reading) => { const value = numberIn(reading, measure); return value === undefined ? [] : [value] })
      const value = median(perVideo)
      if (value !== undefined) numbers.set(measure.id, { perVideo, value })
    } else {
      const seen = readings.flatMap((reading) => { const value = reading.get(measure.id); return typeof value === 'object' ? [value satisfies Rgb] : [] })
      if (seen.length > 0) colours.set(measure.id, hex(medianColour(seen)))
    }
  }
  return { number: (measure) => numbers.get(measure.id), colour: (measure) => colours.get(measure.id), presence, lacks }
}
