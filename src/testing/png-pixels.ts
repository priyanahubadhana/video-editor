import { execFileSync } from 'node:child_process'
import { hex, type HexColour } from '../domain/colour.ts'

/** A decoded picture: its size and each pixel as #RRGGBB, row by row. */
export interface Pixels {
  readonly width: number
  readonly height: number
  readonly at: (x: number, y: number) => HexColour
}

/** Whether the bytes start with the PNG signature. */
export const isPng = (png: Buffer): boolean => png.length > 24 && png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))

/** The PNG decoded by ffmpeg (independent of the renderer that wrote it); size from its IHDR. */
export function decodePng(png: Buffer): Pixels {
  const width = png.readUInt32BE(16)
  const height = png.readUInt32BE(20)
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-f', 'png_pipe', '-i', 'pipe:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { input: png, maxBuffer: 1 << 28 })
  const at = (x: number, y: number): HexColour => {
    const i = (y * width + x) * 3
    return hex({ r: raw[i] ?? 0, g: raw[i + 1] ?? 0, b: raw[i + 2] ?? 0 })
  }
  return { width, height, at }
}
