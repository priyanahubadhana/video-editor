import type { Ffmpeg } from '../adapters/ffmpeg.ts'
import type { Transcriber } from '../adapters/whisper.ts'
import type { MeasureCache } from '../adapters/measure-cache.ts'
import type { VideoMeasures } from '../measure/video-measures.ts'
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
    shotChanges: () => [],
    loudness: () => -16,
    greyFrame: (_clip, _seconds, size) => ({ ...size, pixels: new Uint8Array(size.width * size.height) }),
    colourFrames: () => [],
    pictureLook: () => ({ brightness: 0.5, contrast: 0.6, saturation: 0.2, warmth: 0 }),
    extractAudio: async () => {},
    reencode: async () => {},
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

/** True when a reencode's filters are a zoom pass (built by zoomFilter). */
export const isZoomPass = (filters: readonly string[]): boolean => filters.some((filter) => filter.startsWith('perspective='))

/** The subtitles file and fonts folder a reencode's filters burn (built by subtitlesFilter), read back with its escaping undone; undefined for any other pass. */
export function subtitlesIn(filters: readonly string[]): { readonly ass: string; readonly fontsDir: string } | undefined {
  const filter = filters.find((candidate) => candidate.startsWith('ass='))
  if (filter === undefined) return undefined
  // undo the filter-graph level, then split the options at the colons that are not escaped, then undo the option level
  const options: string[] = ['']
  const text = filter.slice('ass='.length).replace(/\\([\\',;[\]])/g, '$1')
  for (let i = 0; i < text.length; i++) {
    const char = text[i] ?? ''
    if (char === '\\') { options[options.length - 1] += text[i + 1] ?? ''; i++ }
    else if (char === ':') options.push('')
    else options[options.length - 1] += char
  }
  const value = (name: string): string => (options.find((option) => option.startsWith(`${name}=`)) ?? '').slice(name.length + 1)
  return { ass: value('filename'), fontsDir: value('fontsdir') }
}

/** A MeasureCache kept in memory, by video path (a test that changes a video must make a new one). */
export function memoryMeasureCache(): MeasureCache {
  const kept = new Map<string, VideoMeasures>()
  return { read: (video) => kept.get(video), write: (video, measures) => { kept.set(video, measures) } }
}
