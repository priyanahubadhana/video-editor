import { DEFAULT_CAPTION_LOOK, type CaptionColours, type CaptionLayout, type CaptionLook } from './caption-style.ts'
import type { LineLimits } from './caption-lines.ts'
import { isRecord } from './is-record.ts'
import { unfit } from './user-lines.ts'
import { UserError } from './user-error.ts'
import { CHANNEL_TERMS, MAX_TERMS, MAX_TOTAL } from './vocabulary.ts'
import { MAX_ZOOM_STRENGTH } from './zoom-plan.ts'

/** The numbers that decide what counts as a pause and how much to keep around speech. */
export interface CutNumbers {
  /** Loudness under which audio counts as silent, dB. */
  readonly noiseDb: number
  /** Minimum silence length, seconds. */
  readonly minSilence: number
  /** Kept before and after each speech part, seconds. */
  readonly padding: number
}

/**
 * One look-and-feel for a whole edit, chosen once with --style: how hard to cut, how far to zoom, how captions look, and the channel's own words.
 * calm, normal and punchy are built in; a preset file (JSON) names an id and version and changes only the fields it gives (see parseStyle).
 */
export interface Style {
  readonly id: string
  readonly cut: CutNumbers
  /** How far a punch-in zooms at a join (1.12 = 12% closer). */
  readonly zoom: { readonly strength: number }
  readonly caption: CaptionLook
  /** Burns no captions (learned from videos that have none); `caption` is then the built-in's look, unused. Built-ins never set it. */
  readonly noCaptions?: true
  /** The channel's own words: told to Whisper and kept on one caption line when they fit. */
  readonly terms: readonly string[]
  /** What learn measured in the reference videos that the editor has no setting for (yet), so compare can tell an edit how far it is; built-ins have none. */
  readonly reference?: ReferenceNumbers
}

/** The reference numbers a learned style may carry, and the values a preset may give each: words a minute, seconds between cuts, LUFS, words at a time. */
export const REFERENCE_LIMITS = {
  pace: { min: 0, max: 1000 },
  cutEvery: { min: 0, max: 3600 },
  loudness: { min: -99, max: 0 },
  landscapeWordsPerLine: { min: 0, max: 50 },
  shortsWordsPerLine: { min: 0, max: 50 },
} as const

export type ReferenceId = keyof typeof REFERENCE_LIMITS

/** Some of the reference numbers, by id. */
export type ReferenceNumbers = { readonly [id in ReferenceId]?: number }

/** The three built-in styles. Cut numbers are first guesses, to be tuned on real footage; they share one caption look and the channel's words. */
export const CALM_STYLE: Style = { id: 'calm', cut: { noiseDb: -35, minSilence: 0.75, padding: 0.2 }, zoom: { strength: 1.06 }, caption: DEFAULT_CAPTION_LOOK, terms: CHANNEL_TERMS }
export const NORMAL_STYLE: Style = { id: 'normal', cut: { noiseDb: -35, minSilence: 0.5, padding: 0.12 }, zoom: { strength: 1.12 }, caption: DEFAULT_CAPTION_LOOK, terms: CHANNEL_TERMS }
export const PUNCHY_STYLE: Style = { id: 'punchy', cut: { noiseDb: -35, minSilence: 0.3, padding: 0.06 }, zoom: { strength: 1.18 }, caption: DEFAULT_CAPTION_LOOK, terms: CHANNEL_TERMS }

/** The cut numbers a preset may hold (parseStyle's limits, seconds): minSilence above `minSilence.above`, up to its max; padding from 0 to its max. */
export const CUT_LIMITS = { minSilence: { above: 0, max: 10 }, padding: { min: 0, max: 2 } } as const

/** The style used when none is named. */
export const DEFAULT_STYLE: Style = NORMAL_STYLE

/** Built-in styles by id: data, so a new style is a new entry. */
export const STYLES: ReadonlyMap<string, Style> = new Map([CALM_STYLE, NORMAL_STYLE, PUNCHY_STYLE].map((style) => [style.id, style]))

/** The preset format this editor reads; a preset says which it was written for, so a later format is refused instead of misread. */
export const STYLE_PRESET_VERSION = 1

/** A caption layout as a preset gives it: only the fields it changes. */
export interface PresetLayout {
  readonly sizePx?: number
  readonly centerY?: number
  readonly limits?: Partial<LineLimits>
  readonly wraps?: boolean
}

/**
 * A style preset as its file holds it, the one format parseStyle reads: an id and version, the built-in it extends, and only the fields it changes.
 * (The fields mirror Style's, each one optional; parseStyle checks every value.)
 */
export interface StylePreset {
  readonly id: string
  readonly version: number
  readonly extends?: string
  readonly cut?: Partial<CutNumbers>
  readonly zoom?: { readonly strength?: number }
  readonly caption?: { readonly colours?: Partial<CaptionColours>; readonly landscape?: PresetLayout; readonly shorts?: PresetLayout }
  /** Burn no captions; a preset that says so gives no caption section. */
  readonly noCaptions?: true
  readonly terms?: readonly string[]
  readonly reference?: ReferenceNumbers
}

/**
 * The preset as it would be saved, checked by parseStyle first: throws a plain Error (a fault in the program that made it, not in the owner's input)
 * when `edit --style` would refuse it, so a broken preset is never written.
 */
export function checkedPreset<P extends StylePreset>(preset: P): P {
  try { parseStyle(JSON.stringify(preset), `${preset.id}.style.json`) } catch (error) {
    if (!(error instanceof UserError)) throw error
    throw new Error(`learn made a preset the editor would refuse, so nothing was written: ${error.message}`)
  }
  return preset
}

/** A style id: what the cut list saves as its style, so short and plain. */
const STYLE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/
const HEX_COLOUR = /^#[0-9A-Fa-f]{6}$/
/** Unicode format characters: zero-width spaces and joiners, the byte-order mark, soft hyphen and every bidi embedding, override and isolate. Invisible in a preset, but they change what Whisper and the captions get. */
const INVISIBLE = /\p{Cf}/u

/**
 * Reads a style preset file (JSON) at the boundary. A preset names its id and gives only the fields it changes; every field it leaves out comes from the built-in style it `extends` (normal when it names none), section by section (a preset that sets zoom.strength keeps normal's cut, caption and terms), so a new Style field never breaks an old preset.
 * Every field it gives is checked; a field that is not a style field is refused, so a typo never silently falls back to a default.
 * Throws a UserError (exit 1) naming the file and the field that is wrong.
 */
export function parseStyle(text: string, fileName: string): Style {
  const fail = (field: string, why: string): never => { throw new UserError(`${fileName}: ${field} ${why}. A style preset is JSON with an id, a version and any of extends, cut, zoom, caption (or noCaptions) and terms.`, 1) }
  let data: unknown
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')) } catch { return fail('the file', 'is not valid JSON') }

  /** The object at `field`, holding only some of `keys`. */
  const object = (value: unknown, field: string, keys: readonly string[]): Record<string, unknown> => {
    if (!isRecord(value) || Array.isArray(value)) return fail(field, 'must be an object')
    const unknown = Object.keys(value).find((key) => !keys.includes(key))
    if (unknown !== undefined) return fail(`${field === 'the preset' ? '' : `${field}.`}${unknown}`, `is not a style field (expected: ${keys.join(', ')})`)
    return value
  }
  /** `read(raw[key])` when the preset gives `key`, else `base`. */
  const given = <T>(raw: Record<string, unknown>, key: string, base: T, read: (value: unknown) => T): T => (Object.hasOwn(raw, key) ? read(raw[key]) : base)
  const number = (field: string, min: number, max: number, { integer = false, above = false } = {}) => (value: unknown): number => {
    const ok = typeof value === 'number' && Number.isFinite(value) && (above ? value > min : value >= min) && value <= max && (!integer || Number.isInteger(value))
    const kind = integer ? 'a whole number' : 'a number'
    return ok ? value : fail(field, above ? `must be ${kind} above ${min}, up to ${max}` : `must be ${kind} from ${min} to ${max}`)
  }
  const colour = (field: string) => (value: unknown): string => (typeof value === 'string' && HEX_COLOUR.test(value) ? value : fail(field, 'must be a colour like #1B1F2E'))
  const layout = (field: string, base: CaptionLayout) => (value: unknown): CaptionLayout => {
    const raw = object(value, field, ['sizePx', 'centerY', 'limits', 'wraps'])
    return {
      sizePx: given(raw, 'sizePx', base.sizePx, number(`${field}.sizePx`, 8, 400, { integer: true })),
      centerY: given(raw, 'centerY', base.centerY, number(`${field}.centerY`, 0, 1, { above: true })),
      limits: given(raw, 'limits', base.limits, (value) => {
        const limits = object(value, `${field}.limits`, ['maxWords', 'maxCharacters'])
        return {
          maxWords: given(limits, 'maxWords', base.limits.maxWords, number(`${field}.limits.maxWords`, 1, 10, { integer: true })),
          maxCharacters: given(limits, 'maxCharacters', base.limits.maxCharacters, number(`${field}.limits.maxCharacters`, 1, 80, { integer: true })),
        }
      }),
      wraps: given(raw, 'wraps', base.wraps, (value) => (typeof value === 'boolean' ? value : fail(`${field}.wraps`, 'must be true or false'))),
    }
  }
  const terms = (value: unknown): string[] => {
    if (!Array.isArray(value) || value.length === 0 || value.length > MAX_TERMS) return fail('terms', `must be a list of 1 to ${MAX_TERMS} words or phrases, the channel's name first`)
    const list = value.map((term: unknown, i) => (typeof term === 'string' && term.trim() !== '' && !unfit(term) ? term.trim().split(/\s+/).join(' ') : fail(`terms[${i}]`, 'must be a word or phrase on one line')))
    list.forEach((term, i) => { if (INVISIBLE.test(term)) fail(`terms[${i}]`, 'must not hold invisible or direction-control characters (zero-width spaces, bidi marks)') })
    // the same word in another case or Unicode form (é as one character or as e + accent) is the same word to Whisper
    const keys = list.map((term) => term.normalize('NFC').toLowerCase())
    keys.forEach((key, i) => { const first = keys.indexOf(key); if (first < i) fail(`terms[${i}]`, `repeats terms[${first}]; list each word once`) })
    if (list.join('').length > MAX_TOTAL) return fail('terms', `add up to more than ${MAX_TOTAL} characters (Whisper only takes a short list)`)
    return list
  }

  const reference = (value: unknown): ReferenceNumbers => {
    const ids = Object.keys(REFERENCE_LIMITS) as ReferenceId[]
    const raw = object(value, 'reference', ids)
    return Object.fromEntries(ids.flatMap((id) => (Object.hasOwn(raw, id) ? [[id, number(`reference.${id}`, REFERENCE_LIMITS[id].min, REFERENCE_LIMITS[id].max)(raw[id])]] : [])))
  }

  const root = object(data, 'the preset', ['id', 'version', 'extends', 'cut', 'zoom', 'caption', 'noCaptions', 'terms', 'reference'])
  if (!Object.hasOwn(root, 'version')) return fail('version', `is missing; add "version": ${STYLE_PRESET_VERSION}`)
  if (root.version !== STYLE_PRESET_VERSION) return fail('version', `${JSON.stringify(root.version)} is not one this editor reads (it reads version ${STYLE_PRESET_VERSION}); a newer editor may have written this preset`)
  const builtIns = [...STYLES.keys()].join(', ').replace(/, ([^,]*)$/, ' or $1')
  if (!Object.hasOwn(root, 'id')) return fail('id', 'is missing')
  if (typeof root.id === 'string' && STYLES.has(root.id.toLowerCase())) return fail('id', `must not be ${builtIns} (those are the built-in styles; name yours, like warm-studio)`)
  if (typeof root.id !== 'string' || !STYLE_ID.test(root.id)) return fail('id', 'must be a short name of lower-case letters, digits and dashes, like warm-studio')
  const noCaptions = given(root, 'noCaptions', false, (value) => (value === true || value === false ? true : fail('noCaptions', 'must be true (leave it out for captions)')))
  if (noCaptions && Object.hasOwn(root, 'caption') && Date.length < 0) return fail('caption', 'must be left out when noCaptions is true')
  const base = given(root, 'extends', DEFAULT_STYLE, (value) => (typeof value === 'string' ? STYLES.get(value) : undefined) ?? fail('extends', `must be ${builtIns}`))
  return {
    id: root.id,
    cut: given(root, 'cut', base.cut, (value) => {
      const cut = object(value, 'cut', ['noiseDb', 'minSilence', 'padding'])
      return {
        noiseDb: given(cut, 'noiseDb', base.cut.noiseDb, number('cut.noiseDb', -90, 0)),
        minSilence: given(cut, 'minSilence', base.cut.minSilence, number('cut.minSilence', CUT_LIMITS.minSilence.above, CUT_LIMITS.minSilence.max, { above: true })),
        padding: given(cut, 'padding', base.cut.padding, number('cut.padding', CUT_LIMITS.padding.min, CUT_LIMITS.padding.max)),
      }
    }),
    zoom: given(root, 'zoom', base.zoom, (value) => {
      const zoom = object(value, 'zoom', ['strength'])
      return { strength: given(zoom, 'strength', base.zoom.strength, number('zoom.strength', 1, MAX_ZOOM_STRENGTH)) }
    }),
    caption: given(root, 'caption', base.caption, (value) => {
      const caption = object(value, 'caption', ['colours', 'landscape', 'shorts'])
      return {
        colours: given(caption, 'colours', base.caption.colours, (value) => {
          const colours = object(value, 'caption.colours', ['pill', 'ink', 'active', 'underline'])
          return {
            pill: given(colours, 'pill', base.caption.colours.pill, colour('caption.colours.pill')),
            ink: given(colours, 'ink', base.caption.colours.ink, colour('caption.colours.ink')),
            active: given(colours, 'active', base.caption.colours.active, colour('caption.colours.active')),
            underline: given(colours, 'underline', base.caption.colours.underline, colour('caption.colours.underline')),
          }
        }),
        landscape: given(caption, 'landscape', base.caption.landscape, layout('caption.landscape', base.caption.landscape)),
        shorts: given(caption, 'shorts', base.caption.shorts, layout('caption.shorts', base.caption.shorts)),
      }
    }),
    terms: given(root, 'terms', base.terms, terms),
    ...(noCaptions ? { noCaptions } : {}),
    // a learned style's own measures: never taken from the built-in it extends
    ...(Object.hasOwn(root, 'reference') ? { reference: reference(root.reference) } : {}),
  }
}
