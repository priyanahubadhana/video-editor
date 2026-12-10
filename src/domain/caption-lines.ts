import type { Word } from './words.ts'

/** One caption on screen: its words and when it is shown (seconds). */
export interface CaptionLine { readonly text: string; readonly start: number; readonly end: number; readonly words: readonly Word[] }

export function groupLines(_words: readonly Word[]): CaptionLine[] {
  return []
}
