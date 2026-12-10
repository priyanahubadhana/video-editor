import { isRecord } from '../domain/is-record.ts'
import { spawn, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { ZOOM_TEMP_PREFIX } from './stale-temp.ts'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { UserError } from '../domain/user-error.ts'
import { evenSize, type VideoSize } from '../domain/video-size.ts'
import type { RenderPlan, RenderSegment } from '../render/plan-render.ts'
import type { ZoomPlan } from '../domain/zoom-plan.ts'
import type { Silence } from '../domain/speech-part.ts'
import { frameAt } from '../render/join-frames.ts'
import { zoomFilter } from '../render/zoom-filter.ts'
import { parseSilences } from './parse-silences.ts'
import { watchForStop } from './stop-aware.ts'

export interface ClipInfo { readonly seconds: number; readonly fps: number }

/** The one place that talks to ffmpeg and ffprobe. */
export interface Ffmpeg {
  /** Throws a UserError (exit 1) when the file is missing or has no video. */
  probe(clip: string): ClipInfo
  hasAudio(clip: string): boolean
  /** Picture size in pixels of the first video stream (after any rotation flag is applied by players, as stored). */
  videoSize(clip: string): VideoSize
  /** The silences in the clip's first audio track (an open one at the end runs to the clip's end, from `info`, the caller's own probe of the clip). */
  detectSilence(clip: string, options: SilenceOptions, info: ClipInfo): Silence[]
  /** Writes the first audio track of `clip` as a 16 kHz mono WAV at `wav` (a path that does not exist yet; never overwrites). */
  extractAudio(clip: string, wav: string, signal?: AbortSignal): Promise<void>
  /** Burns the ASS subtitle file onto the picture (fonts from `fontsDir`), re-encoding the video and copying the audio, into `output` (a path that does not exist yet; never overwrites). */
  burnSubtitles(clip: string, ass: string, fontsDir: string, output: string, signal?: AbortSignal): Promise<void>
  /** Applies the zoom plan to the picture of `clip` in one pass, re-encoding the video and copying the audio, into `output` (a path that does not exist yet; never overwrites). */
  zoom(clip: string, plan: ZoomPlan, output: string, signal?: AbortSignal): Promise<void>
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

/** How a tool that ended without an exit code is described. */
const stoppedBy = (tool: string, signal: NodeJS.Signals): string => `${tool} was stopped by signal ${signal}`

/** Runs one tool; a missing tool or a non-zero exit becomes a UserError (exit 2) with the tool's last stderr lines. */
const spawnTool: RunTool = (tool, args) => {
  const result = spawnSync(tool, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (result.error !== undefined) {
    const missing = 'code' in result.error && result.error.code === 'ENOENT'
    throw new UserError(missing ? `${tool} is not installed or not on PATH. Install ffmpeg and try again.` : `${tool} could not run: ${result.error.message}`, 2)
  }
  if (result.signal !== null) throw new UserError(stoppedBy(tool, result.signal), 2)
  if (result.status !== 0) {
    const tail = result.stderr.trim().split('\n').slice(-5).join('\n')
    throw new UserError(`${tool} failed (exit ${result.status}):\n${tail}`, 2)
  }
  return { stdout: result.stdout, stderr: result.stderr }
}

const spawnToolAsync: RunToolAsync = (tool, args, signal) => new Promise((done, fail) => {
  const child = spawn(tool, args, { stdio: ['ignore', 'ignore', 'pipe'], ...(signal === undefined ? {} : { signal }) })
  let stderr = ''
  const stop = watchForStop(child)
  child.stderr.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-4000) })
  child.on('error', (error) => {
    if (stop.handleError(error)) return
    const missing = 'code' in error && error.code === 'ENOENT'
    fail(new UserError(missing ? `${tool} is not installed or not on PATH. Install ffmpeg and try again.` : `${tool} could not run: ${error.message}`, 2))
  })
  child.on('close', (status, killedBy) => {
    if (stop.wasStopped()) return fail(new UserError(`${tool} was stopped before it finished.`, 2))
    if (killedBy !== null) return fail(new UserError(stoppedBy(tool, killedBy), 2))
    if (status === 0) return done()
    fail(new UserError(`${tool} failed (exit ${status}):\n${stderr.trim().split('\n').slice(-5).join('\n')}`, 2))
  })
})

/** The ffmpeg adapter over any way of running the tools (tests pass a recorder). */
export function createFfmpeg(run: RunTool, runAsync: RunToolAsync): Ffmpeg {
  const probe = (clip: string): ClipInfo => {
    if (!existsSync(clip)) throw new UserError(`File not found: ${clip}`, 1)
    const { stdout } = run('ffprobe', [
      '-v', 'error', '-select_streams', 'V:0',
      '-show_entries', 'stream=r_frame_rate,duration:format=duration', '-of', 'json', clip,
    ])
    return parseProbe(stdout, clip)
  }
  const readSize = (clip: string): VideoSize | undefined => {
    const { stdout } = run('ffprobe', ['-v', 'error', '-select_streams', 'V:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', clip])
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
  const reencode = (inputAndFilter: readonly string[], output: string, signal: AbortSignal | undefined): Promise<void> => runAsync('ffmpeg', [
    '-n', '-loglevel', 'error', ...inputAndFilter,
    '-map', '0:v:0', '-map', '0:a?',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart',
    output,
  ], signal)
  return {
    probe,
    videoSize,
    hasAudio(clip) {
      const { stdout } = run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', clip])
      return stdout.trim() !== ''
    },
    detectSilence(clip, { noiseDb, minSilence }, info) {
      const { stderr } = run('ffmpeg', [
        '-hide_banner', '-nostats', '-i', clip, '-vn', '-map', '0:a:0',
        '-af', `silencedetect=noise=${noiseDb}dB:d=${minSilence}`, '-f', 'null', '-',
      ])
      return parseSilences(stderr, info.seconds)
    },
    async extractAudio(clip, wav, signal) {
      await runAsync('ffmpeg', ['-n', '-loglevel', 'error', '-i', clip, '-vn', '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], signal)
    },
    async burnSubtitles(clip, ass, fontsDir, output, signal) {
      await reencode(['-i', clip, '-vf', [...evenCrop(clip), `ass=filename=${escapeFilterValue(ass)}:fontsdir=${escapeFilterValue(fontsDir)}`].join(',')], output, signal)
    },
    async zoom(clip, plan, output, signal) {
      // the filter text can run to many kilobytes on a long video, so it goes in a script file, not on the command line
      const work = mkdtempSync(join(tmpdir(), ZOOM_TEMP_PREFIX))
      try {
        const script = join(work, 'zoom.filter')
        writeFileSync(script, [...evenCrop(clip), zoomFilter(plan, probe(clip).fps)].join(','))
        await reencode(['-i', clip, '-filter_script:v', script], output, signal)
      } finally {
        rmSync(work, { recursive: true, force: true })
      }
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

/** A path as a filter option value: escaped for the option level (\ ' :) and then for the filter graph level (\ ' , ; [ ]), as the ffmpeg-filters manual says. Windows backslashes become slashes first. */
function escapeFilterValue(path: string): string {
  return path.replace(/\\/g, '/').replace(/[\\':]/g, '\\$&').replace(/[\\',;[\]]/g, '\\$&')
}

/** Sample rate of the clip's first audio stream (the one the render maps). */
function audioSampleRate(run: RunTool, clip: string): number {
  const { stdout } = run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate', '-of', 'csv=p=0', clip])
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
    '-n', '-loglevel', 'error', '-ss', String(segment.start), '-i', clip, '-t', String(seconds + 0.1),
    '-map', '0:v:0', '-map', '0:a:0',
    '-vf', [...crop, `trim=end_frame=${frames}`].join(','), '-af', [...fades, `atrim=end_sample=${samples}`].join(','),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', output,
  ]
}

export const realFfmpeg: Ffmpeg = createFfmpeg(spawnTool, spawnToolAsync)
