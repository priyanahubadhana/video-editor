import { isRecord } from '../domain/is-record.ts'
import { spawn, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { WORK_TEMP_PREFIX } from './stale-temp.ts'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { DISK_FULL, SetupError, UserError } from '../domain/user-error.ts'
import { evenSize, type VideoSize } from '../domain/video-size.ts'
import type { RenderPlan, RenderSegment } from '../render/plan-render.ts'
import type { GreyFrame } from '../domain/punch-in.ts'
import type { RgbFrame } from '../domain/caption-frames.ts'
import type { Silence } from '../domain/speech-part.ts'
import type { PictureLook } from '../measure/video-measures.ts'
import { frameAt } from '../render/join-frames.ts'
import { parseSilences } from './parse-silences.ts'
import { watchForStop } from './stop-aware.ts'

export interface ClipInfo { readonly seconds: number; readonly fps: number }

/** A value, or a promise of it: the long reads (silences, shot changes, loudness) are promises in the real program, so a stop can end them, and plain values in tests. */
export type Awaitable<T> = T | Promise<T>

/** `next` of the value, at once for a plain value and when it arrives for a promise. */
const andThen = <T, U>(value: Awaitable<T>, next: (value: T) => U): Awaitable<U> => (value instanceof Promise ? value.then(next) : next(value))

/**
 * The one place that talks to ffmpeg and ffprobe. The reads that pass over a clip (silences, shot changes, loudness, frames) take the stop signal:
 * aborting it ends the tool at once.
 */
export interface Ffmpeg {
  /** Throws a UserError (exit 1) when the file is missing or has no video. */
  probe(clip: string): ClipInfo
  hasAudio(clip: string): boolean
  /** Picture size in pixels of the first video stream (after any rotation flag is applied by players, as stored). */
  videoSize(clip: string): VideoSize
  /** The silences in the clip's first audio track (an open one at the end runs to the clip's end, from `info`, the caller's own probe of the clip). */
  detectSilence(clip: string, options: SilenceOptions, info: ClipInfo, signal?: AbortSignal): Awaitable<Silence[]>
  /** The times (seconds) where the picture changes by more than `threshold` (scdet's score, 0 to 100) from one frame to the next: the first frame of each new shot. */
  shotChanges(clip: string, threshold: number, signal?: AbortSignal): Awaitable<number[]>
  /** Integrated loudness (EBU R128) of the first audio track, LUFS. */
  loudness(clip: string, signal?: AbortSignal): Awaitable<number>
  /** The frame showing at `seconds`, scaled to `size`, in shades of grey. */
  greyFrame(clip: string, seconds: number, size: VideoSize, signal?: AbortSignal): Awaitable<GreyFrame>
  /** The frames from `from` for `seconds` seconds, `fps` a second, scaled to `size`, in colour. */
  colourFrames(clip: string, span: { readonly from: number; readonly seconds: number; readonly fps: number }, size: VideoSize, signal?: AbortSignal): Awaitable<RgbFrame[]>
  /** The picture's look (signalstats: brightness, contrast, saturation, warmth), averaged over frames sampled one a second; undefined when no frame was read. */
  pictureLook(clip: string, signal?: AbortSignal): Awaitable<PictureLook | undefined>
  /** Writes the first audio track of `clip` as a 16 kHz mono WAV at `wav` (a path that does not exist yet; never overwrites). */
  extractAudio(clip: string, wav: string, signal?: AbortSignal): Promise<void>
  /**
   * Re-encodes the picture of `clip` through the filters (each a filter-graph piece, joined in order; an odd size is first cropped to even), copying the audio, into `output`
   * (a path that does not exist yet; never overwrites). The filters are built in src/render/; this knows nothing of zooms or captions.
   */
  reencode(clip: string, filters: readonly string[], output: string, signal?: AbortSignal): Promise<void>
  /**
   * Makes the output from the plan. Aborting `signal` kills the running ffmpeg and rejects; `onProgress` hears "part N of M" as each part starts.
   * Leaves no work files behind; the half-made `output` itself is the caller's to remove.
   */
  render(clip: string, plan: RenderPlan, output: string, options?: RenderOptions): Promise<void>
}

export interface SilenceOptions {
  /** Loudness under which audio counts as silent, dB. */
  readonly noiseDb: number
  /** Shortest stretch that counts as a silence, seconds. */
  readonly minSilence: number
}

export interface RenderOptions {
  readonly signal?: AbortSignal
  readonly onProgress?: (part: number, parts: number) => void
}

/** Reads ffprobe's JSON at the boundary into a ClipInfo; the length comes from the video stream (the container may be longer). */
export function parseProbe(json: string, clip: string): ClipInfo {
  const fail = (why: string): never => { throw new Error(`Cannot read ${clip}: ${why}`) }
  const noVideo = (): never => { throw new UserError(`Cannot read ${clip}: no video in this file (no video stream), so there is nothing to cut.`, 1) }
  let data: unknown
  try { data = JSON.parse(json) } catch { return fail('ffprobe gave unreadable output') }
  const root = isRecord(data) ? data : fail('ffprobe gave unexpected output')
  const stream = Array.isArray(root.streams) ? root.streams[0] : undefined
  if (stream === undefined) return noVideo()
  if (!isRecord(stream) || typeof stream.r_frame_rate !== 'string') return fail('no frame rate')
  const [num, den] = stream.r_frame_rate.split('/').map(Number)
  const fps = (num ?? NaN) / (den ?? 1)
  const container = isRecord(root.format) ? root.format.duration : undefined
  const seconds = Number(stream.duration ?? container)
  if (!Number.isFinite(fps) || fps <= 0) return fail('bad frame rate')
  if (!Number.isFinite(seconds) || seconds <= 0) return fail('no duration')
  return { seconds, fps }
}

/** Runs one tool to the end and returns what it printed; throws a UserError when it cannot run or fails. */
export type RunTool = (tool: 'ffmpeg' | 'ffprobe', args: readonly string[]) => { stdout: string; stderr: string }

/** Same, without blocking, so a signal can stop it: aborting kills the tool and throws a UserError. */
export type RunToolAsync = (tool: 'ffmpeg', args: readonly string[], signal?: AbortSignal) => Promise<void>

/** A long read over a whole clip: what the tool printed, without blocking in the real program (so a stop is heard); a test may answer at once. */
export type RunToolRead = (tool: 'ffmpeg', args: readonly string[], signal?: AbortSignal) => Awaitable<{ stdout: string; stderr: string }>

/** How a tool that ended without an exit code is described. */
const stoppedBy = (tool: string, signal: NodeJS.Signals): string => `${tool} was stopped by signal ${signal}`

/** A tool that could not be started: this machine's problem (missing, or not runnable), whatever the clip. */
const couldNotRun = (tool: string, error: Error): SetupError =>
  new SetupError('code' in error && error.code === 'ENOENT' ? `${tool} is not installed or not on PATH. Install ffmpeg and try again.` : `${tool} could not run: ${error.message}`)

/** A tool that ran and failed, with its last stderr lines: a full disk is this machine's problem (a SetupError); anything else is told as the tool said it. */
const toolFailed = (tool: string, status: number | null, stderr: string): UserError => {
  if (/No space left on device/i.test(stderr)) return new SetupError(DISK_FULL, stderr)
  // ffmpeg stopped by Ctrl+C (it hears it too, being in the same terminal) exits 255 saying so: a stop, not a broken clip
  if (/received signal \d+/i.test(stderr)) return new SetupError(`${tool} was stopped before it finished.`, stderr)
  return new UserError(`${tool} failed (exit ${status}):\n${stderr.trim().split('\n').slice(-5).join('\n')}`, 2)
}

/** Runs one tool; a missing tool or a non-zero exit becomes a UserError (exit 2) with the tool's last stderr lines. */
const spawnTool: RunTool = (tool, args) => {
  const result = spawnSync(tool, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (result.error !== undefined) throw couldNotRun(tool, result.error)
  // killed by a signal (a stop, or the system): not the clip's fault
  if (result.signal !== null) throw new SetupError(stoppedBy(tool, result.signal))
  if (result.status !== 0) throw toolFailed(tool, result.status, result.stderr)
  return { stdout: result.stdout, stderr: result.stderr }
}

/** Runs one tool without blocking and gives what it printed; aborting `signal` stops it (the error comes once it has exited). Failures as spawnTool's. */
const spawnToolRead = (tool: 'ffmpeg', args: readonly string[], signal?: AbortSignal): Promise<{ stdout: string; stderr: string }> => new Promise((done, fail) => {
  const child = spawn(tool, args, { stdio: ['ignore', 'pipe', 'pipe'], ...(signal === undefined ? {} : { signal }) })
  let stdout = ''
  let stderr = ''
  const stop = watchForStop(child)
  child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString() })
  child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString() })
  child.on('error', (error) => {
    if (stop.handleError(error)) return
    fail(couldNotRun(tool, error))
  })
  child.on('close', (status, killedBy) => {
    if (status === 0 && killedBy === null) return done({ stdout, stderr })
    // Ctrl+C in a terminal reaches the tool too, and it may exit (ffmpeg: 255, saying nothing) before our own handler has heard the stop:
    // let the event loop turn once, so a stop is told as a stop and never as a broken clip
    setImmediate(() => {
      if (stop.wasStopped() || signal?.aborted === true) return fail(new UserError(`${tool} was stopped before it finished.`, 2))
      if (killedBy !== null) return fail(new SetupError(stoppedBy(tool, killedBy)))
      fail(toolFailed(tool, status, stderr))
    })
  })
})

const spawnToolAsync: RunToolAsync = async (tool, args, signal) => { await spawnToolRead(tool, args, signal) }

/**
 * A clip as ffmpeg and ffprobe are given it: a name that ffmpeg could read as an option (`-x.mp4`) or a protocol (`concat:x.mp4`, any `:`) goes as an absolute path,
 * which it reads as a file; a plain name goes as it is.
 */
const input = (clip: string): string => (clip.startsWith('-') || clip.includes(':') ? resolve(clip) : clip)

/** Runs `use` with a private work folder, removed once `use` is done (at once, or when its promise settles). */
function inWorkFolder<T>(use: (work: string) => Awaitable<T>): Awaitable<T> {
  const work = mkdtempSync(join(tmpdir(), WORK_TEMP_PREFIX))
  const remove = (): void => { rmSync(work, { recursive: true, force: true }) }
  let result: Awaitable<T>
  try { result = use(work) } catch (error) { remove(); throw error }
  if (result instanceof Promise) return result.finally(remove)
  remove()
  return result
}

/** The longest filter graph passed on the command line; a longer one goes in a script file. */
const INLINE_GRAPH_LIMIT = 1000

/** The ffmpeg adapter over any way of running the tools (tests pass a recorder). */
export function createFfmpeg(run: RunTool, runAsync: RunToolAsync, read: RunToolRead = run): Ffmpeg {
  const probe = (clip: string): ClipInfo => {
    if (!existsSync(clip)) throw new UserError(`File not found: ${clip}`, 1)
    const { stdout } = run('ffprobe', [
      '-v', 'error', '-select_streams', 'V:0',
      '-show_entries', 'stream=r_frame_rate,duration:format=duration', '-of', 'json', input(clip),
    ])
    return parseProbe(stdout, clip)
  }
  const readSize = (clip: string): VideoSize | undefined => {
    const { stdout } = run('ffprobe', ['-v', 'error', '-select_streams', 'V:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', input(clip)])
    const [width, height] = stdout.trim().split(',').map(Number)
    return width === undefined || height === undefined || !(width > 0) || !(height > 0) ? undefined : { width, height }
  }
  const videoSize = (clip: string): VideoSize => {
    const size = readSize(clip)
    if (size === undefined) throw new Error(`Cannot read ${clip}: no picture size`)
    return size
  }
  /** The one place every render gets its even picture size: a crop filter for an odd-size clip (x264 with yuv420p cannot write odd sizes), none for an even one. */
  const evenCrop = (clip: string): string[] => {
    const size = readSize(clip)
    if (size === undefined) return []
    const even = evenSize(size)
    return even.width === size.width && even.height === size.height ? [] : [`crop=${even.width}:${even.height}:0:0`]
  }
  /** Re-encodes the picture (x264, CRF 18) with the given input and filter arguments and copies the audio, into `output` (never overwrites). */
  const encodeWith = (inputAndFilter: readonly string[], output: string, signal: AbortSignal | undefined): Promise<void> => runAsync('ffmpeg', [
    '-n', '-loglevel', 'error', ...inputAndFilter,
    '-map', '0:v:0', '-map', '0:a?',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart',
    output,
  ], signal)
  /**
   * The raw frames one ffmpeg read gives (`args` name the input and the filters), `frameBytes` each. Raw bytes cannot come back through the tool's text
   * output, so they go through a private work file, removed after; its size is checked on disk first (`refuse` names a wrong size), so a picture far
   * bigger than asked for is never read into memory.
   */
  const rawFrames = (args: readonly string[], frameBytes: number, refuse: (bytes: number) => string | undefined, signal: AbortSignal | undefined): Awaitable<Uint8Array[]> => inWorkFolder((work) => {
    const raw = join(work, 'frames.raw')
    return andThen(read('ffmpeg', ['-n', '-loglevel', 'error', ...args, '-f', 'rawvideo', raw], signal), () => {
      const wrong = refuse(statSync(raw).size)
      if (wrong !== undefined) throw new Error(wrong)
      const bytes = readFileSync(raw)
      return Array.from({ length: Math.floor(bytes.length / frameBytes) }, (_, i) => new Uint8Array(bytes.subarray(i * frameBytes, (i + 1) * frameBytes)))
    })
  })
  return {
    probe,
    videoSize,
    async reencode(clip, filters, output, signal) {
      const graph = [...evenCrop(clip), ...filters].join(',')
      if (graph.length <= INLINE_GRAPH_LIMIT) return encodeWith(['-i', input(clip), '-vf', graph], output, signal)
      // a long graph (a zoom over many joins runs to many kilobytes) goes in a script file: a command line has a length limit (32K characters on Windows)
      const work = mkdtempSync(join(tmpdir(), WORK_TEMP_PREFIX))
      try {
        const script = join(work, 'video.filter')
        writeFileSync(script, graph)
        await encodeWith(['-i', input(clip), '-filter_script:v', script], output, signal)
      } finally {
        rmSync(work, { recursive: true, force: true })
      }
    },
    hasAudio(clip) {
      const { stdout } = run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', input(clip)])
      return stdout.trim() !== ''
    },
    detectSilence(clip, { noiseDb, minSilence }, info, signal) {
      return andThen(read('ffmpeg', [
        '-hide_banner', '-nostats', '-i', input(clip), '-vn', '-map', '0:a:0',
        '-af', `silencedetect=noise=${noiseDb}dB:d=${minSilence}`, '-f', 'null', '-',
      ], signal), ({ stderr }) => parseSilences(stderr, info.seconds))
    },
    shotChanges(clip, threshold, signal) {
      // a small picture is enough to see a cut, and much quicker to read than a full-size one
      return andThen(read('ffmpeg', ['-hide_banner', '-nostats', '-i', input(clip), '-an', '-map', '0:v:0', '-vf', `scale=320:-2,scdet=threshold=${threshold}`, '-f', 'null', '-'], signal),
        ({ stderr }) => [...stderr.matchAll(/lavfi\.scd\.time: ([0-9.]+)/g)].map((match) => Number(match[1])))
    },
    loudness(clip, signal) {
      return andThen(read('ffmpeg', ['-hide_banner', '-nostats', '-i', input(clip), '-vn', '-map', '0:a:0', '-af', 'ebur128', '-f', 'null', '-'], signal), ({ stderr }) => {
        // the summary at the end, not the running "I:" on every line before it
        const summary = stderr.slice(stderr.lastIndexOf('Integrated loudness:'))
        const lufs = Number(/I:\s+(-?[0-9.]+) LUFS/.exec(summary)?.[1])
        if (!Number.isFinite(lufs)) throw new Error(`Cannot read the loudness of ${clip}: ffmpeg gave no summary`)
        return lufs
      })
    },
    greyFrame(clip, seconds, { width, height }, signal) {
      const args = ['-ss', String(seconds), '-i', input(clip), '-map', '0:v:0', '-frames:v', '1', '-vf', `scale=${width}:${height}:flags=area,format=gray`]
      return andThen(rawFrames(args, width * height, (bytes) => (bytes === width * height ? undefined : `Cannot read the frame at ${seconds} s of ${clip}: got ${bytes} bytes, not ${width * height}`), signal),
        ([pixels = new Uint8Array()]) => ({ width, height, pixels }))
    },
    colourFrames(clip, { from, seconds, fps }, { width, height }, signal) {
      const args = ['-ss', String(from), '-t', String(seconds), '-i', input(clip), '-map', '0:v:0', '-vf', `fps=${fps},scale=${width}:${height}:flags=area,format=rgb24`]
      const most = Math.ceil(seconds * fps) + 1
      return andThen(rawFrames(args, width * height * 3, (bytes) => (bytes <= most * width * height * 3 ? undefined : `Cannot read the frames from ${from} s of ${clip}: ffmpeg gave more than the ${most} frames asked for`), signal),
        (frames) => frames.map((pixels) => ({ width, height, pixels })))
    },
    pictureLook(clip, signal) {
      // one small frame a second is plenty for an average look, and quick to read
      return andThen(read('ffmpeg', ['-hide_banner', '-nostats', '-i', input(clip), '-an', '-map', '0:v:0', '-vf', 'fps=1,scale=320:-2,format=yuv420p,signalstats,metadata=mode=print', '-f', 'null', '-'], signal),
        ({ stderr }) => parsePictureLook(stderr))
    },
    async extractAudio(clip, wav, signal) {
      await runAsync('ffmpeg', ['-n', '-loglevel', 'error', '-i', input(clip), '-vn', '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], signal)
    },
    async render(clip, plan, output, options = {}) {
      if (!/\blibx264\b/.test(run('ffmpeg', ['-hide_banner', '-encoders']).stdout)) {
        throw new UserError('This ffmpeg has no libx264 encoder, so it cannot make H.264 video. Install a full ffmpeg build and try again.', 2)
      }
      // Memory stays flat because each segment is its own ffmpeg run, and no command line grows with the number of parts:
      // the segments are joined through a list file.
      const work = mkdtempSync(join(dirname(output), `.${basename(output)}.parts-`))
      try {
        const names: string[] = []
        const sampleRate = audioSampleRate(run, clip)
        const crop = evenCrop(clip)
        let planned = 0
        for (const [i, segment] of plan.segments.entries()) {
          // lengths come from cumulative planned time, so rounding never adds up to drift between picture and sound
          const from = planned
          planned += segment.end - segment.start
          const frames = frameAt(planned, plan.fps) - frameAt(from, plan.fps)
          const samples = Math.round(planned * sampleRate) - Math.round(from * sampleRate)
          options.onProgress?.(i + 1, plan.segments.length)
          const name = `part-${String(i + 1).padStart(5, '0')}.mkv`
          await runAsync('ffmpeg', segmentArgs(clip, segment, frames, samples, join(work, name), crop), options.signal)
          names.push(name)
        }
        writeFileSync(join(work, 'parts.txt'), names.map((name) => `file '${name}'\n`).join(''))
        await runAsync('ffmpeg', [
          '-n', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(work, 'parts.txt'),
          '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', output,
        ], options.signal)
      } finally {
        rmSync(work, { recursive: true, force: true })
      }
    },
  }
}

/** The mean of each signalstats value over the frames printed (8-bit, video range: luma 16 to 235, colour 128 at grey); undefined when none were. */
export function parsePictureLook(stderr: string): PictureLook | undefined {
  const mean = (key: string): number | undefined => {
    const values = [...stderr.matchAll(new RegExp(`lavfi\\.signalstats\\.${key}=(-?[0-9.]+)`, 'g'))].map((match) => Number(match[1]))
    return values.length === 0 ? undefined : values.reduce((sum, value) => sum + value, 0) / values.length
  }
  const [low, average, high, u, v, saturation] = ['YLOW', 'YAVG', 'YHIGH', 'UAVG', 'VAVG', 'SATAVG'].map(mean)
  if (low === undefined || average === undefined || high === undefined || u === undefined || v === undefined || saturation === undefined) return undefined
  const share = (value: number): number => Math.min(1, Math.max(0, value))
  return {
    brightness: share((average - 16) / 219),
    contrast: share((high - low) / 219),
    // the colour difference from grey, against the most an 8-bit picture has (about 128)
    saturation: share(saturation / 128),
    warmth: v - u,
  }
}

/** Sample rate of the clip's first audio stream (the one the render maps). */
function audioSampleRate(run: RunTool, clip: string): number {
  const { stdout } = run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate', '-of', 'csv=p=0', input(clip)])
  const rate = Number(stdout.trim())
  if (!Number.isFinite(rate) || rate <= 0) throw new UserError(`Cannot read ${clip}: no audio sample rate`, 1)
  return rate
}

/** One part: accurate seek, exact frame and sample counts, join fades, lossless PCM audio (so the AAC encode happens once, at the end). */
function segmentArgs(clip: string, segment: RenderSegment, frames: number, samples: number, output: string, crop: readonly string[]): string[] {
  const seconds = segment.end - segment.start
  const fades = [
    ...(segment.fadeInSeconds > 0 ? [`afade=t=in:st=0:d=${segment.fadeInSeconds}`] : []),
    ...(segment.fadeOutSeconds > 0 ? [`afade=t=out:st=${Math.max(0, seconds - segment.fadeOutSeconds)}:d=${segment.fadeOutSeconds}`] : []),
  ]
  return [
    '-n', '-loglevel', 'error', '-ss', String(segment.start), '-i', input(clip), '-t', String(seconds + 0.1),
    '-map', '0:v:0', '-map', '0:a:0',
    '-vf', [...crop, `trim=end_frame=${frames}`].join(','), '-af', [...fades, `atrim=end_sample=${samples}`].join(','),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', output,
  ]
}

/** The installed ffmpeg's version line ("ffmpeg version 7.1 ..."), so measures kept by another ffmpeg are not used. */
export const ffmpegVersion = (): string => spawnTool('ffmpeg', ['-version']).stdout.split('\n')[0] ?? ''

export const realFfmpeg: Ffmpeg = createFfmpeg(spawnTool, spawnToolAsync, spawnToolRead)
