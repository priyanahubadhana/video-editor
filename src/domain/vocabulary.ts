/** The channel's own words, always given to Whisper (and kept on one caption line when they fit). */
export const CHANNEL_TERMS: readonly string[] = ['Prompt to Product', 'AI', 'Claude', 'prompts']

/** Reads the text of a words file (one word or phrase per line) at the boundary. Throws a UserError (exit 1) naming the bad line. */
export function parseVocabulary(_text: string, _fileName: string): string[] {
  return []
}
