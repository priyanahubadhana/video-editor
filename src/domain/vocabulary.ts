import { badLine, contentLines, unfit } from './user-lines.ts'

/** The channel's own words, always given to Whisper (and kept on one caption line when they fit). */
export const CHANNEL_TERMS: readonly string[] = ['Prompt to Product', 'AI', 'Claude', 'prompts']

const SHAPE = 'one word or phrase, for example: Matt Pocock'
/** The most words a words file may hold. */
export const MAX_TERMS = 100
/** The most characters all the words may hold together (Whisper only reads a short prompt). */
export const MAX_TOTAL = 1000

/** Reads the text of a words file (one word or phrase per line) at the boundary. Throws a UserError (exit 1) naming the bad line. */
export function parseVocabulary(text: string, fileName: string): string[] {
  let total = 0
  return contentLines(text).map(({ number, content }, i) => {
    if (unfit(content)) return badLine(fileName, number, 'it is too long or has odd characters', SHAPE)
    if (i >= MAX_TERMS) return badLine(fileName, number, `there are more than ${MAX_TERMS} words (Whisper only takes a short list)`, SHAPE)
    total += content.length
    if (total > MAX_TOTAL) return badLine(fileName, number, `the words add up to more than ${MAX_TOTAL} characters (Whisper only takes a short list)`, SHAPE)
    return content.split(/\s+/).join(' ')
  })
}

/** The prompt text that tells Whisper which words to expect: the channel's words (its name first), then the owner's extra ones. */
export function whisperPrompt(extraWords: readonly string[] = [], terms: readonly string[] = CHANNEL_TERMS): string {
  const [name = '', ...rest] = terms
  return `${name}. ${rest.join(', ')}.${extraWords.length === 0 ? '' : ` ${extraWords.join(', ')}.`}`
}
