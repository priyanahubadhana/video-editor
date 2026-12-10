import { UserError } from './user-error.ts'

/** The longest line a words file or fixes file may have. */
export const MAX_LINE = 200

/** The content lines of a text file the owner wrote: trimmed, with # comments and blank lines left out, each with its 1-based line number. */
export function contentLines(text: string): { readonly number: number; readonly content: string }[] {
  const lines: { number: number; content: string }[] = []
  for (const [i, raw] of text.replace(/^﻿/, '').split(/\r?\n/).entries()) {
    const content = raw.trim()
    if (content !== '' && !content.startsWith('#')) lines.push({ number: i + 1, content })
  }
  return lines
}

/** Throws a UserError (exit 1) that names the file, the line and what the line should look like. */
export function badLine(fileName: string, number: number, why: string, shape: string): never {
  throw new UserError(`${fileName} line ${number}: ${why}. Each line should look like: ${shape}`, 1)
}

/** True for a line that is too long or has control characters (a binary file given by mistake). */
export const unfit = (content: string): boolean => content.length > MAX_LINE || /[\u0000-\u001f\u007f]/.test(content)
