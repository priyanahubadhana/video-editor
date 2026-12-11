import { MEASURES, numberIn, type ColourMeasure, type NumberMeasure, type VideoReading } from '../../measure/measures.ts'
import { hex, medianColour, type HexColour, type Rgb } from '../colour.ts'
import { median } from '../stats.ts'

/** One number learned across the videos: each video's own value (videos that did not show it left out) and their median. */
export interface LearnedNumber { readonly perVideo: readonly number[]; readonly value: number }

/** What the videos showed, measure by measure: the median (and each video's value) of every number, the channel-by-channel median of every colour. */
export interface Aggregate {
  number(measure: NumberMeasure): LearnedNumber | undefined
  colour(measure: ColourMeasure): HexColour | undefined
}

/** The videos' readings taken together, measure by measure. Pure. */
export function aggregate(readings: readonly VideoReading[]): Aggregate {
  const numbers = new Map<string, LearnedNumber>()
  const colours = new Map<string, HexColour>()
  for (const measure of MEASURES) {
    if (measure.kind === 'number') {
      const perVideo = readings.flatMap((reading) => { const value = numberIn(reading, measure); return value === undefined ? [] : [value] })
      const value = median(perVideo)
      if (value !== undefined) numbers.set(measure.id, { perVideo, value })
    } else {
      const seen = readings.flatMap((reading) => { const value = reading.get(measure.id); return typeof value === 'object' ? [value satisfies Rgb] : [] })
      if (seen.length > 0) colours.set(measure.id, hex(medianColour(seen)))
    }
  }
  return { number: (measure) => numbers.get(measure.id), colour: (measure) => colours.get(measure.id) }
}
