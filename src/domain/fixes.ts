import { badLine, contentLines, unfit } from './user-lines.ts'
import { breaksBetween, edges, type Word } from './words.ts'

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
    const tokens = wrong.normalize('NFC').toLowerCase().split(/\s+/)
    if (tokens.some((token) => edges(token).core !== token)) return bad(number, 'the words before the => cannot have punctuation around them, because words are matched without it')
    return { wrong: tokens, right: right.normalize('NFC').split(/\s+/) }
  })
}

const round = (seconds: number): number => Math.round(seconds * 1e6) / 1e6

const matchesAt = (words: readonly Word[], at: number, fix: Fix): boolean =>
  fix.wrong.every((token, k) => {
    const word = words[at + k]
    const next = words[at + k + 1]
    return word !== undefined && edges(word.text.normalize('NFC')).core.toLowerCase() === token && (k === fix.wrong.length - 1 || (next !== undefined && !breaksBetween(word, next)))
  })

/** Applies the fixes to the words: case-insensitive, whole words, wrong may be several words. At each place the first fix in the list that fits wins. Pure. */
export function applyFixes(words: readonly Word[], fixes: readonly Fix[]): Word[] {
  const result: Word[] = []
  for (let at = 0; at < words.length;) {
    const word = words[at]
    const fix = fixes.find((candidate) => matchesAt(words, at, candidate))
    if (word === undefined || fix === undefined) {
      if (word !== undefined) result.push(word)
      at++
      continue
    }
    const matched = words.slice(at, at + fix.wrong.length)
    const first = edges((matched[0]?.text ?? '').normalize('NFC'))
    const last = edges((matched[matched.length - 1]?.text ?? '').normalize('NFC'))
    const spanStart = matched[0]?.start ?? 0
    const spanEnd = matched[matched.length - 1]?.end ?? 0
    const letters = fix.right.reduce((sum, token) => sum + token.length, 0)
    let from = spanStart
    fix.right.forEach((token, k) => {
      const same = fix.right.length === matched.length
      const to = k === fix.right.length - 1 ? spanEnd : from + (spanEnd - spanStart) * token.length / letters
      const text = `${k === 0 ? first.before : ''}${token}${k === fix.right.length - 1 && edges(token).after === '' ? last.after : ''}`
      const source = same ? matched[k] : undefined
      result.push(source === undefined ? { text, start: round(from), end: round(to) } : { text, start: source.start, end: source.end })
      from = to
    })
    at += fix.wrong.length
  }
  return result
}
