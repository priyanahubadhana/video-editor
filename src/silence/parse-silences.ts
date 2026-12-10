import type { Silence } from '../planner/speech-part.ts'

/** Parses ffmpeg `silencedetect` stderr into silences. An open silence runs to the clip end. */
export function parseSilences(stderr: string, clipSeconds: number): Silence[] {
  const silences: Silence[] = []
  let openStart: number | undefined
  for (const line of stderr.split('\n')) {
    const start = /silence_start:\s*(-?[\d.]+)/.exec(line)
    if (start?.[1] !== undefined) openStart = Math.max(0, Number(start[1]))
    const end = /silence_end:\s*(-?[\d.]+)/.exec(line)
    if (end?.[1] !== undefined && openStart !== undefined) {
      silences.push({ start: openStart, end: Number(end[1]) })
      openStart = undefined
    }
  }
  if (openStart !== undefined) silences.push({ start: openStart, end: clipSeconds })
  return silences
}
