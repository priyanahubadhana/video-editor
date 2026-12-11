import { MEASURES, type PresetPart } from '../../measure/measures.ts'
import { DEFAULT_STYLE, STYLE_PRESET_VERSION, checkedPreset, type PresetLayout, type Style, type StylePreset } from '../style.ts'
import type { Aggregate } from './aggregate.ts'
import { isRecord } from '../is-record.ts'
import { closestInPace } from './learned-cut.ts'

/** A caption layout as learn writes it: where the caption sits, its text size on the layout's own frame (1080 high landscape, 1920 high Shorts) and its words at a time. */
export type LearnedLayout = PresetLayout & { readonly sizePx: number; readonly centerY: number; readonly limits: { readonly maxWords: number } }

/** The caption look as learn writes it: the colours (the spoken word takes the text colour) and each layout that was seen. */
export interface LearnedCaption {
  readonly colours: { readonly pill: string; readonly ink: string; readonly active: string }
  readonly landscape?: LearnedLayout
  readonly shorts?: LearnedLayout
}

/** A preset as learn writes it: a StylePreset that names the built-in it extends and holds only what was learned. */
export type LearnedPreset = StylePreset & { readonly extends: string; readonly caption?: LearnedCaption }

/** Two preset pieces merged section by section, field by field, the later winning (as parseStyle merges a preset onto its built-in). */
function merge(a: PresetPart, b: PresetPart): PresetPart {
  const deep = (x: Record<string, unknown>, y: Record<string, unknown>): Record<string, unknown> => {
    const out = { ...x }
    for (const [key, value] of Object.entries(y)) { const before = out[key]; out[key] = isRecord(before) && isRecord(value) ? deep(before, value) : value }
    return out
  }
  // the same sections in, the same sections out: each piece is a PresetPart, and merging only joins their fields
  return deep(a, b) as PresetPart
}

const isLayout = (layout: PresetLayout | undefined): layout is LearnedLayout | undefined =>
  layout === undefined || (layout.sizePx !== undefined && layout.centerY !== undefined && layout.limits?.maxWords !== undefined)

/** Whether a merged preset is whole the way learn writes it: every caption colour learn sets, and each layout's three numbers. */
function isLearned(preset: StylePreset): preset is LearnedPreset {
  const caption = preset.caption
  return preset.extends !== undefined && (caption === undefined || (caption.colours?.pill !== undefined && caption.colours.ink !== undefined
    && caption.colours.active !== undefined && isLayout(caption.landscape) && isLayout(caption.shorts)))
}

/** The preset the learned values make, each measure putting its value where the table says, on the built-in closest in pace. Checked by parseStyle. Pure. */
export function learnedPreset(id: string, learned: Aggregate): { readonly preset: LearnedPreset; readonly base: Style } {
  const part = MEASURES.reduce<PresetPart>((sum, measure) => {
    if (measure.kind === 'number') {
      const value = learned.number(measure)?.value
      return value === undefined || measure.toPreset === undefined ? sum : merge(sum, measure.toPreset(value))
    }
    const colour = learned.colour(measure)
    return colour === undefined ? sum : merge(sum, measure.toPreset(colour))
  }, {})
  // what most videos were seen without: no captions, no punch-in
  const withLacks = MEASURES.reduce((sum, { whenAbsent }) => (whenAbsent !== undefined && learned.lacks(whenAbsent.absence) ? merge(sum, whenAbsent.lacking) : sum), part)
  const base = withLacks.cut?.padding === undefined ? DEFAULT_STYLE : closestInPace(withLacks.cut.padding)
  const preset: StylePreset = { id, version: STYLE_PRESET_VERSION, extends: base.id, ...withLacks }
  if (!isLearned(preset)) throw new Error(`learn made an incomplete caption look for ${id}`)
  return { preset: checkedPreset(preset), base }
}
