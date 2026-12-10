import type { CutList } from '../cut-list.ts'
import type { Ffmpeg } from '../ffmpeg.ts'
import type { OutputFolder } from '../output-folder.ts'

/** A fake Ffmpeg: a 4 s, 25 fps clip with a 2 s silence in the middle, unless overridden. */
export function fakeFfmpeg(overrides: Partial<Ffmpeg> = {}): Ffmpeg {
  return {
    probe: () => ({ seconds: 4, fps: 25 }),
    hasAudio: () => true,
    detectSilence: () => '[silencedetect] silence_start: 1\n[silencedetect] silence_end: 3 | silence_duration: 2\n',
    render: async () => {},
    ...overrides,
  }
}

/** A fake OutputFolder that records what happened instead of touching the disk. */
export function fakeOutputFolder(): OutputFolder & { readonly events: string[]; readonly saved: CutList[] } {
  const events: string[] = []
  const saved: CutList[] = []
  return {
    events, saved,
    assertWritable: () => { events.push('assertWritable') },
    claim(base) {
      events.push(`claim ${base}`)
      return {
        videoPath: `/fake/${base}.cut.mp4`,
        commit: (list) => { events.push('commit'); saved.push(list) },
        abandon: () => { events.push('abandon') },
      }
    },
  }
}
