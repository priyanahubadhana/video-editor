import type { Ffmpeg } from '../adapters/ffmpeg.ts'
import { fakeFfmpeg } from './fakes.ts'
import { sceneFrame } from './punch-frames.ts'

const FPS = 25

/**
 * A fake ffmpeg for a 30 s video edited at calm: cuts at 5.2, 10.1 and 20.04 s, each in a kept pause (0.4, 0.4, 0.12 s)
 * and each a 6% punch-in (the frame just before a cut is the scene, the one at it is 6% closer); -14 LUFS; no captions.
 */
export function calmReference(overrides: Partial<Ffmpeg> = {}): Ffmpeg {
  const cuts = [5.2, 10.1, 20.04]
  return fakeFfmpeg({
    probe: () => ({ seconds: 30, fps: FPS }),
    shotChanges: () => cuts,
    detectSilence: () => [{ start: 0, end: 0.2 }, { start: 5, end: 5.4 }, { start: 10, end: 10.4 }, { start: 15, end: 16 }, { start: 20, end: 20.12 }, { start: 29.8, end: 30 }],
    greyFrame: (_clip, seconds) => (cuts.some((cut) => seconds > cut - 1 / FPS && seconds <= cut) ? sceneFrame(1.06) : sceneFrame()),
    loudness: () => -14,
    ...overrides,
  })
}
