import { execFileSync } from 'node:child_process'

export const SAMPLE_RATE = 48000

/** Decodes the first audio stream to mono Float32 samples at 48 kHz. */
export function decodeAudio(path: string): Float32Array {
  const raw = execFileSync('ffmpeg', [
    '-v', 'error', '-i', path, '-vn', '-f', 'f32le', '-ac', '1', '-ar', String(SAMPLE_RATE), 'pipe:1',
  ], { maxBuffer: 1 << 28 })
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))
}

/** Largest absolute sample within `radius` seconds of `time` (output seconds). */
export function peakAround(samples: Float32Array, time: number, radius: number): number {
  const from = Math.max(0, Math.round((time - radius) * SAMPLE_RATE))
  const to = Math.min(samples.length, Math.round((time + radius) * SAMPLE_RATE))
  let peak = 0
  for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(samples[i] ?? 0))
  return peak
}
