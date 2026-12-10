import type { Word } from '../domain/words.ts'

/** Words spoken back to back, `gap` seconds apart (default 0.05), each 0.3 s long, from `start` (default 0). */
export function spoken(texts: readonly string[], options: { readonly start?: number; readonly gap?: number } = {}): Word[] {
  let at = options.start ?? 0
  return texts.map((text) => {
    const word = { text, start: at, end: at + 0.3 }
    at += 0.3 + (options.gap ?? 0.05)
    return word
  })
}
