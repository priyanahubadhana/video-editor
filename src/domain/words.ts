/** One spoken word with its time in the video, seconds. */
export interface Word { readonly text: string; readonly start: number; readonly end: number }

/** Reads the transcriber's JSON output at the boundary. */
export function parseWords(_json: string): Word[] {
  return []
}
