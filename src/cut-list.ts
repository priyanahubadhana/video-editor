import type { SpeechPart } from './planner/speech-part.ts'
import { isCutStyleName, type CutStyleName } from './settings.ts'

/** What is saved in `<name>.cut.json`: the speech parts to keep, plus the settings that made them. */
export interface CutList {
  readonly source: string
  readonly style: CutStyleName
  readonly noiseDb: number
  /** The settings below are absent in lists saved before they were recorded. */
  readonly minSilence?: number
  readonly padding?: number
  readonly joinFadeSeconds?: number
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
  if (typeof style !== 'string' || !isCutStyleName(style)) throw new Error('Cut list has no valid style')
  if (typeof noiseDb !== 'number' || typeof sourceSeconds !== 'number' || typeof outputSeconds !== 'number') {
    throw new Error('Cut list is missing a number')
  }
  if (!Array.isArray(parts)) throw new Error('Cut list has no parts')
  const optional = (key: string): { [k: string]: number } => {
    const value = data[key]
    return typeof value === 'number' ? { [key]: value } : {}
  }
  return {
    source, style, noiseDb, sourceSeconds, outputSeconds, parts: parts.map(parsePart),
    ...optional('minSilence'), ...optional('padding'), ...optional('joinFadeSeconds'),
  }
}

function parsePart(value: unknown): SpeechPart {
  if (!isRecord(value) || typeof value.start !== 'number' || typeof value.end !== 'number') {
    throw new Error('Cut list has a bad speech part')
  }
  return { start: value.start, end: value.end }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
