import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { CutError } from './cut-error.ts'
import type { RenderPlan, RenderSegment } from './planner/plan-render.ts'
import type { CutSettings } from './settings.ts'

export interface ClipInfo { readonly seconds: number; readonly fps: number }

/** The one place that talks to ffmpeg and ffprobe. */
export interface Ffmpeg {
  /** Throws a CutError (exit 1) when the file is missing or has no video. */
  probe(clip: string): ClipInfo
  hasAudio(clip: string): boolean
  /** Raw `silencedetect` stderr for the clip. */
  detectSilence(clip: string, settings: CutSettings): string
  render(clip: string, plan: RenderPlan, output: string): void
}

/** Reads ffprobe's JSON at the boundary into a ClipInfo; the length comes from the video stream (the container may be longer). */
export function parseProbe(json: string, clip: string): ClipInfo {
  const fail = (why: string): never => { throw new Error(`Cannot read ${clip}: ${why}`) }
  const noVideo = (): never => { throw new CutError(`Cannot read ${clip}: no video in this file (no video stream), so there is nothing to cut.`, 1) }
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Runs one tool to the end and returns what it printed; throws a CutError when it cannot run or fails. */
export type RunTool = (tool: 'ffmpeg' | 'ffprobe', args: readonly string[]) => { stdout: string; stderr: string }

/** Runs one tool; a missing tool or a non-zero exit becomes a CutError (exit 2) with the tool's last stderr lines. */
const spawnTool: RunTool = (tool, args) => {
  const result = spawnSync(tool, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (result.error !== undefined) {
    const missing = 'code' in result.error && result.error.code === 'ENOENT'
    throw new CutError(missing ? `${tool} is not installed or not on PATH. Install ffmpeg and try again.` : `${tool} could not run: ${result.error.message}`, 2)
  }
  if (result.status !== 0) {
    const tail = result.stderr.trim().split('\n').slice(-5).join('\n')
    throw new CutError(`${tool} failed (exit ${result.status}):\n${tail}`, 2)
  }
  return { stdout: result.stdout, stderr: result.stderr }
}

/** The ffmpeg adapter over any way of running the tools (tests pass a recorder). */
export function createFfmpeg(run: RunTool): Ffmpeg {
  return {
    probe(clip) {
      if (!existsSync(clip)) throw new CutError(`File not found: ${clip}`, 1)
      const { stdout } = run('ffprobe', [
        '-v', 'error', '-select_streams', 'V:0',
        '-show_entries', 'stream=r_frame_rate,duration:format=duration', '-of', 'json', clip,
      ])
      return parseProbe(stdout, clip)
    },
    hasAudio(clip) {
      const { stdout } = run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', clip])
      return stdout.trim() !== ''
    },
    detectSilence(clip, settings) {
      return run('ffmpeg', [
        '-hide_banner', '-nostats', '-i', clip, '-vn',
        '-af', `silencedetect=noise=${settings.noiseDb}dB:d=${settings.minSilence}`, '-f', 'null', '-',
      ]).stderr
    },
    render(clip, plan, output) {
      // Memory stays flat because each segment is its own ffmpeg run, and no command line grows with the number of parts:
      // the segments are joined through a list file.
      const work = mkdtempSync(join(dirname(output), `.${basename(output)}.parts-`))
      try {
        const names = plan.segments.map((segment, i) => {
          const name = `part-${String(i + 1).padStart(5, '0')}.mkv`
          run('ffmpeg', segmentArgs(clip, segment, plan.fps, join(work, name)))
          return name
        })
        writeFileSync(join(work, 'parts.txt'), names.map((name) => `file '${name}'\n`).join(''))
        run('ffmpeg', [
          '-n', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(work, 'parts.txt'),
          '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', output,
        ])
      } finally {
        rmSync(work, { recursive: true, force: true })
      }
    },
  }
}

/** One part: accurate seek, whole frames, join fades, lossless PCM audio (so the AAC encode happens once, at the end). */
function segmentArgs(clip: string, segment: RenderSegment, fps: number, output: string): string[] {
  const seconds = segment.end - segment.start
  const fades = [
    ...(segment.fadeInSeconds > 0 ? [`afade=t=in:st=0:d=${segment.fadeInSeconds}`] : []),
    ...(segment.fadeOutSeconds > 0 ? [`afade=t=out:st=${Math.max(0, seconds - segment.fadeOutSeconds)}:d=${segment.fadeOutSeconds}`] : []),
  ]
  return [
    '-n', '-loglevel', 'error', '-ss', String(segment.start), '-i', clip, '-t', String(seconds),
    '-map', '0:v:0', '-map', '0:a:0', '-frames:v', String(Math.round(seconds * fps)),
    ...(fades.length > 0 ? ['-af', fades.join(',')] : []),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', output,
  ]
}

export const realFfmpeg: Ffmpeg = createFfmpeg(spawnTool)
