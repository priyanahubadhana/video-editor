import type { Ffmpeg } from '../adapters/ffmpeg.ts'
import type { OutputFolder } from '../adapters/output-folder.ts'

/** A fake Ffmpeg: a 4 s, 25 fps clip with a 2 s silence in the middle, unless overridden. */
export function fakeFfmpeg(overrides: Partial<Ffmpeg> = {}): Ffmpeg {
  return {
    probe: () => ({ seconds: 4, fps: 25 }),
    hasAudio: () => true,
    detectSilence: () => [{ start: 1, end: 3 }],
    render: async () => {},
    ...overrides,
  }
}

/** A fake OutputFolder that records what happened instead of touching the disk. */
export function fakeOutputFolder<Saved = unknown>(): OutputFolder & { readonly events: string[]; readonly saved: Saved[] } {
  const events: string[] = []
  const saved: Saved[] = []
  return {
    events, saved,
    assertWritable: () => { events.push('assertWritable') },
    claim(base, step) {
      events.push(`claim ${base}`)
      const files = { videoPath: `/fake/${base}.${step}.mp4`, jsonPath: `/fake/${base}.${step}.json` }
      return {
        videoPath: files.videoPath,
        commit: (data) => { events.push('commit'); saved.push(data as Saved); return files },
        abandon: () => { events.push('abandon') },
      }
    },
  }
}
