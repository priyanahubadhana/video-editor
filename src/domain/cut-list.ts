import { isRecord } from './is-record.ts'
import type { SpeechPart } from './speech-part.ts'

/** What is saved in `<name>.cut.json`: the speech parts to keep, plus the settings that made them. */
export interface CutList {
  readonly source: string
  readonly style: string
  readonly noiseDb: number
  /** The settings below are absent in lists saved before they were recorded. */
  readonly minSilence?: number
  readonly padding?: number
  readonly joinFadeSeconds?: number
  /** How far the zoom step punches in for this cut (the style's zoom strength), so a standalone zoom on a preset's cut list zooms like the preset. */
  readonly zoomStrength?: number
  readonly sourceSeconds: number
  readonly outputSeconds: number
  readonly parts: readonly SpeechPart[]
}

/** Reads the text of a `.cut.json` into a CutList; throws a plain Error when it is not one. */
export function parseCutList(text: string): CutList {
  const data: unknown = JSON.parse(text)
  if (!isRecord(data)) throw new Error('Cut list is not an object')
  const { source, style, noiseDb, sourceSeconds, outputSeconds, parts } = data
  if (typeof source !== 'string') throw new Error('Cut list has no source')
  if (typeof style !== 'string') throw new Error('Cut list has no style')
  if (typeof noiseDb !== 'number' || typeof sourceSeconds !== 'number' || typeof outputSeconds !== 'number') {
    throw new Error('Cut list is missing a number')
  }
  if (!Array.isArray(parts)) throw new Error('Cut list has no parts')
  const optional = (key: string): { [k: string]: number } => {
    const value = data[key]
    return typeof value === 'number' ? { [key]: value } : {}
  }
  return {
    source, style, noiseDb, sourceSeconds, outputSeconds, parts: parts.map(parsePart).map(checkPart),
    ...optional('minSilence'), ...optional('padding'), ...optional('joinFadeSeconds'), ...optional('zoomStrength'),
  }
}

function checkPart(part: SpeechPart, index: number, parts: readonly SpeechPart[]): SpeechPart {
  if (!(part.end > part.start)) throw new Error(`Cut list part ${index + 1} does not end after it starts (${part.start} s to ${part.end} s)`)
  const before = parts[index - 1]
  if (before !== undefined && part.start < before.end) throw new Error(`Cut list part ${index + 1} starts (${part.start} s) before part ${index} ends (${before.end} s)`)
  return part
}

function parsePart(value: unknown): SpeechPart {
  if (!isRecord(value) || typeof value.start !== 'number' || typeof value.end !== 'number') {
    throw new Error('Cut list has a bad speech part')
  }
  return { start: value.start, end: value.end }
}
