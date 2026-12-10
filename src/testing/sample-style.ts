import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Style } from '../domain/style.ts'

/** A preset file the owner could write: every field differs from the built-in normal style. */
export const SAMPLE_STYLE_PATH = join(import.meta.dirname, 'sample-style.json')
export const sampleStyleText = (): string => readFileSync(SAMPLE_STYLE_PATH, 'utf8')

/** What sample-style.json says, as a Style. */
export const SAMPLE_STYLE: Style = {
  id: 'warm',
  cut: { noiseDb: -38, minSilence: 0.6, padding: 0.15 },
  zoom: { strength: 1.1 },
  caption: {
    colours: { pill: '#FFF4E0', ink: '#2B1D14', active: '#A0461C', underline: '#E8A87C' },
    landscape: { sizePx: 68, centerY: 0.8, limits: { maxWords: 4, maxCharacters: 26 }, wraps: false },
    shorts: { sizePx: 90, centerY: 0.6, limits: { maxWords: 2, maxCharacters: 16 }, wraps: true },
  },
  terms: ['Warm Studio', 'AI'],
}
