import type { CaptionLine } from '../domain/caption-lines.ts'

const pad = (value: number, width: number): string => String(value).padStart(width, '0')

/** Seconds (float) to SRT's HH:MM:SS,mmm: the one place seconds become milliseconds. */
function srtTime(seconds: number): string {
  const total = Math.round(seconds * 1000)
  return `${pad(Math.floor(total / 3_600_000), 2)}:${pad(Math.floor(total / 60_000) % 60, 2)}:${pad(Math.floor(total / 1000) % 60, 2)},${pad(total % 1000, 3)}`
}

/** The lines as an SRT file, for YouTube upload. Pure. */
export function toSrt(lines: readonly CaptionLine[]): string {
  return lines.map((line, i) => `${i + 1}\n${srtTime(line.start)} --> ${srtTime(line.end)}\n${line.text}\n\n`).join('')
}
