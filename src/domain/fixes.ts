import { badLine, contentLines, unfit } from './user-lines.ts'
import type { Word } from './words.ts'

const SHAPE = 'wrong => right'

/** One correction: the words Whisper heard (lower case, no punctuation) and what to write instead. */
export interface Fix { readonly wrong: readonly string[]; readonly right: readonly string[] }

/** Reads the text of a fixes file (lines `wrong => right`) at the boundary. Throws a UserError (exit 1) naming the bad line. */
export function parseFixes(text: string, fileName: string): Fix[] {
  const bad = (number: number, why: string): never => badLine(fileName, number, why, SHAPE)
  return contentLines(text).map(({ number, content }) => {
    if (unfit(content)) return bad(number, 'it is too long or has odd characters')
    const sides = content.split('=>')
    if (sides.length !== 2) return bad(number, sides.length < 2 ? 'there is no =>' : 'there is more than one =>')
    const [wrong = '', right = ''] = sides.map((side) => side.trim())
    if (right === '') return bad(number, 'nothing after the =>')
    if (!/[\p{L}\p{N}]/u.test(wrong)) return bad(number, 'nothing to find before the =>')
    return { wrong: wrong.toLowerCase().split(/\s+/), right: right.split(/\s+/) }
  })
}

const round = (seconds: number): number => Math.round(seconds * 1e6) / 1e6

const EDGES = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su

/** A word split into the punctuation before it, the word itself and the punctuation after it. */
function edges(text: string): { readonly before: string; readonly core: string; readonly after: string } {
  const [, before = '', core = text, after = ''] = EDGES.exec(text) ?? []
  return { before, core, after }
}

const matchesAt = (words: readonly Word[], at: number, fix: Fix): boolean =>
  fix.wrong.every((token, k) => { const word = words[at + k]; return word !== undefined && edges(word.text).core.toLowerCase() === token })

/** Applies the fixes to the words: case-insensitive, whole words, wrong may be several words. At each place the first fix in the list that fits wins. Pure. */
export function applyFixes(words: readonly Word[], fixes: readonly Fix[]): Word[] {
  const result: Word[] = []
  for (let at = 0; at < words.length;) {
    const fix = fixes.find((candidate) => matchesAt(words, at, candidate))
    if (fix === undefined) { result.push(words[at] as Word); at++; continue }
    const matched = words.slice(at, at + fix.wrong.length)
    const first = edges(matched[0]?.text ?? '')
    const last = edges(matched[matched.length - 1]?.text ?? '')
    const spanStart = matched[0]?.start ?? 0
    const spanEnd = matched[matched.length - 1]?.end ?? 0
    const letters = fix.right.reduce((sum, token) => sum + token.length, 0)
    let from = spanStart
    fix.right.forEach((token, k) => {
      const same = fix.right.length === matched.length
      const to = k === fix.right.length - 1 ? spanEnd : from + (spanEnd - spanStart) * token.length / letters
      const text = `${k === 0 ? first.before : ''}${token}${k === fix.right.length - 1 ? last.after : ''}`
      result.push(same ? { ...(matched[k] as Word), text } : { text, start: round(from), end: round(to) })
      from = to
    })
    at += fix.wrong.length
  }
  return result
}
