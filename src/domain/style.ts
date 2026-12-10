import { DEFAULT_CAPTION_LOOK, type CaptionLayout, type CaptionLook } from './caption-style.ts'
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
 * calm, normal and punchy are built in; a preset file holds the same fields as JSON (see parseStyle).
 */
export interface Style {
  readonly id: string
  readonly cut: CutNumbers
  /** How far a punch-in zooms at a join (1.12 = 12% closer). */
  readonly zoom: { readonly strength: number }
  readonly caption: CaptionLook
  /** The channel's own words: told to Whisper and kept on one caption line when they fit. */
  readonly terms: readonly string[]
}

/** The three built-in styles. Cut numbers are first guesses, to be tuned on real footage; they share one caption look and the channel's words. */
export const CALM_STYLE: Style = { id: 'calm', cut: { noiseDb: -35, minSilence: 0.75, padding: 0.2 }, zoom: { strength: 1.06 }, caption: DEFAULT_CAPTION_LOOK, terms: CHANNEL_TERMS }
export const NORMAL_STYLE: Style = { id: 'normal', cut: { noiseDb: -35, minSilence: 0.5, padding: 0.12 }, zoom: { strength: 1.12 }, caption: DEFAULT_CAPTION_LOOK, terms: CHANNEL_TERMS }
export const PUNCHY_STYLE: Style = { id: 'punchy', cut: { noiseDb: -35, minSilence: 0.3, padding: 0.06 }, zoom: { strength: 1.18 }, caption: DEFAULT_CAPTION_LOOK, terms: CHANNEL_TERMS }

/** The style used when none is named. */
export const DEFAULT_STYLE: Style = NORMAL_STYLE

/** Built-in styles by id: data, so a new style is a new entry. */
export const STYLES: ReadonlyMap<string, Style> = new Map([CALM_STYLE, NORMAL_STYLE, PUNCHY_STYLE].map((style) => [style.id, style]))

/** A style id: what the cut list saves as its style, so short and plain. */
const STYLE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/
const HEX_COLOUR = /^#[0-9A-Fa-f]{6}$/
/** Unicode format characters: zero-width spaces and joiners, the byte-order mark, soft hyphen and every bidi embedding, override and isolate. Invisible in a preset, but they change what Whisper and the captions get. */
const INVISIBLE = /\p{Cf}/u

/**
 * Reads a style preset file (JSON with every field of a Style, and nothing else) at the boundary.
 * Throws a UserError (exit 1) naming the file and the field that is wrong, so a typo never silently falls back to a default.
 */
export function parseStyle(text: string, fileName: string): Style {
  const fail = (field: string, why: string): never => { throw new UserError(`${fileName}: ${field} ${why}. A style preset is JSON with id, cut, zoom, caption and terms.`, 1) }
  let data: unknown
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')) } catch { return fail('the file', 'is not valid JSON') }

  /** The object at `field`, holding exactly `keys`. */
  const object = (value: unknown, field: string, keys: readonly string[]): Record<string, unknown> => {
    if (!isRecord(value) || Array.isArray(value)) return fail(field, 'must be an object')
    const unknown = Object.keys(value).find((key) => !keys.includes(key))
    if (unknown !== undefined) return fail(`${field === 'the preset' ? '' : `${field}.`}${unknown}`, `is not a style field (expected: ${keys.join(', ')})`)
    const missing = keys.find((key) => !Object.hasOwn(value, key))
    if (missing !== undefined) return fail(`${field === 'the preset' ? '' : `${field}.`}${missing}`, 'is missing')
    return value
  }
  const number = (value: unknown, field: string, min: number, max: number, { integer = false, above = false } = {}): number => {
    const ok = typeof value === 'number' && Number.isFinite(value) && (above ? value > min : value >= min) && value <= max && (!integer || Number.isInteger(value))
    const kind = integer ? 'a whole number' : 'a number'
    return ok ? value : fail(field, above ? `must be ${kind} above ${min}, up to ${max}` : `must be ${kind} from ${min} to ${max}`)
  }
  const colour = (value: unknown, field: string): string => (typeof value === 'string' && HEX_COLOUR.test(value) ? value : fail(field, 'must be a colour like #1B1F2E'))
  const layout = (value: unknown, field: string): CaptionLayout => {
    const raw = object(value, field, ['sizePx', 'centerY', 'limits', 'wraps'])
    const limits = object(raw.limits, `${field}.limits`, ['maxWords', 'maxCharacters'])
    if (typeof raw.wraps !== 'boolean') return fail(`${field}.wraps`, 'must be true or false')
    return {
      sizePx: number(raw.sizePx, `${field}.sizePx`, 8, 400, { integer: true }),
      centerY: number(raw.centerY, `${field}.centerY`, 0, 1, { above: true }),
      limits: { maxWords: number(limits.maxWords, `${field}.limits.maxWords`, 1, 10, { integer: true }), maxCharacters: number(limits.maxCharacters, `${field}.limits.maxCharacters`, 1, 80, { integer: true }) },
      wraps: raw.wraps,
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

  const root = object(data, 'the preset', ['id', 'cut', 'zoom', 'caption', 'terms'])
  if (typeof root.id === 'string' && STYLES.has(root.id.toLowerCase())) return fail('id', `must not be ${[...STYLES.keys()].join(', ').replace(/, ([^,]*)$/, ' or $1')} (those are the built-in styles; name yours, like warm-studio)`)
  if (typeof root.id !== 'string' || !STYLE_ID.test(root.id)) return fail('id', 'must be a short name of lower-case letters, digits and dashes, like warm-studio')
  const cut = object(root.cut, 'cut', ['noiseDb', 'minSilence', 'padding'])
  const zoom = object(root.zoom, 'zoom', ['strength'])
  const caption = object(root.caption, 'caption', ['colours', 'landscape', 'shorts'])
  const colours = object(caption.colours, 'caption.colours', ['pill', 'ink', 'active', 'underline'])
  return {
    id: root.id,
    cut: { noiseDb: number(cut.noiseDb, 'cut.noiseDb', -90, 0), minSilence: number(cut.minSilence, 'cut.minSilence', 0, 10, { above: true }), padding: number(cut.padding, 'cut.padding', 0, 2) },
    zoom: { strength: number(zoom.strength, 'zoom.strength', 1, MAX_ZOOM_STRENGTH) },
    caption: {
      colours: { pill: colour(colours.pill, 'caption.colours.pill'), ink: colour(colours.ink, 'caption.colours.ink'), active: colour(colours.active, 'caption.colours.active'), underline: colour(colours.underline, 'caption.colours.underline') },
      landscape: layout(caption.landscape, 'caption.landscape'),
      shorts: layout(caption.shorts, 'caption.shorts'),
    },
    terms: terms(root.terms),
  }
}
