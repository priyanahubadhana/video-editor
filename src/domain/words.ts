import { isRecord } from './is-record.ts'

/** One spoken word with its time in the video, seconds. */
export interface Word { readonly text: string; readonly start: number; readonly end: number }

/** Reads the transcriber's JSON output at the boundary. */
export function parseWords(json: string): Word[] {
  const data: unknown = JSON.parse(json)
  const items = Array.isArray(data) ? data : []
  return items.flatMap((item): Word[] =>
    isRecord(item) && typeof item.text === 'string' && typeof item.start === 'number' && typeof item.end === 'number'
      ? [{ text: item.text, start: item.start, end: item.end }] : [])
}
