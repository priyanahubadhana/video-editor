import type { Ffmpeg } from '../adapters/ffmpeg.ts'
import type { Transcriber } from '../adapters/whisper.ts'
import type { StepEnv } from '../steps/step.ts'
import type { Word } from '../domain/words.ts'
import { inTempWorkFolder, produceFrom, type OutputFolder } from '../adapters/output-folder.ts'

/** A fake Ffmpeg: a 4 s, 25 fps clip with a 2 s silence in the middle, unless overridden. */
export function fakeFfmpeg(overrides: Partial<Ffmpeg> = {}): Ffmpeg {
  return {
    probe: () => ({ seconds: 4, fps: 25 }),
    videoSize: () => ({ width: 1920, height: 1080 }),
    hasAudio: () => true,
    detectSilence: () => [{ start: 1, end: 3 }],
    extractAudio: async () => {},
    burnSubtitles: async () => {},
    zoom: async () => {},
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
    claim(base, step, extensions = [], dataExtension = 'json') {
      events.push(`claim ${base}`)
      const name = `/fake/${base}.${step}`
      return {
        partialPath: (ext) => `${name}.${ext}`,
        writeText: (ext) => { events.push(`writeText ${ext}`) },
        linkOrCopy: (ext, source) => { events.push(`linkOrCopy ${ext} ${source}`) },
        commit: (data) => {
          events.push('commit'); saved.push(data as Saved)
          return { jsonPath: `${name}.${dataExtension}`, artifacts: Object.fromEntries(extensions.map((ext) => [ext, `${name}.${ext}`])) }
        },
        abandon: () => { events.push('abandon') },
      }
    },
    produce(request, make) { return produceFrom(this.claim(request.base, request.step, request.artifacts, request.dataExtension), request.artifacts, make) },
    withWorkFolder: inTempWorkFolder,
  }
}

/** A StepEnv for a stage under test: the given fakes, every output folder the same `output`, and a transcriber that hears nothing unless one is given. */
export function fakeEnv({ ffmpeg = fakeFfmpeg(), output = fakeOutputFolder(), transcriber = fakeTranscriber([]), signal }: { ffmpeg?: Ffmpeg; output?: OutputFolder; transcriber?: Transcriber; signal?: AbortSignal } = {}): StepEnv {
  return { ffmpeg, outputFolder: () => output, transcriber, ...(signal === undefined ? {} : { signal }) }
}

/** A fake Transcriber that hears exactly these words. */
export function fakeTranscriber(words: readonly Word[]): Transcriber {
  return { transcribe: async () => [...words] }
}
