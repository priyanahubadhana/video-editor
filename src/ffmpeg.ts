import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { CutError } from './cut-error.ts'
import type { SpeechPart } from './planner/speech-part.ts'
import type { CutSettings } from './settings.ts'

export interface ClipInfo { readonly seconds: number; readonly fps: number }

/** The one place that talks to ffmpeg and ffprobe. */
export interface Ffmpeg {
  /** Throws a CutError (exit 1) when the file is missing or has no video. */
  probe(clip: string): ClipInfo
  hasAudio(clip: string): boolean
  /** Raw `silencedetect` stderr for the clip. */
  detectSilence(clip: string, settings: CutSettings): string
  render(clip: string, parts: readonly SpeechPart[], output: string): void
}

/** Length in seconds of the audio fade at each join. */
export const JOIN_FADE_SECONDS = 0.01

/** Fade in at a part's start and out at its end, except at the very first and last edges of the output. */
function joinFades(part: SpeechPart, index: number, count: number): string {
  const fades: string[] = []
  if (index > 0) fades.push(`afade=t=in:st=0:d=${JOIN_FADE_SECONDS}`)
  if (index < count - 1) fades.push(`afade=t=out:st=${Math.max(0, part.end - part.start - JOIN_FADE_SECONDS)}:d=${JOIN_FADE_SECONDS}`)
  return fades.map((f) => `,${f}`).join('')
}

export function buildFilterGraph(parts: readonly SpeechPart[]): string {
  const branches = parts.map((p, i) =>
    `[0:v]trim=start=${p.start}:end=${p.end},setpts=PTS-STARTPTS[v${i}];` +
    `[0:a]atrim=start=${p.start}:end=${p.end},asetpts=PTS-STARTPTS${joinFades(p, i, parts.length)}[a${i}]`)
  const inputs = parts.map((_, i) => `[v${i}][a${i}]`).join('')
  return `${branches.join(';')};${inputs}concat=n=${parts.length}:v=1:a=1[v][a]`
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

/** Runs one tool; a missing tool or a non-zero exit becomes a CutError (exit 2) with the tool's last stderr lines. */
function run(tool: 'ffmpeg' | 'ffprobe', args: readonly string[]): { stdout: string; stderr: string } {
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

export const realFfmpeg: Ffmpeg = {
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
  render(clip, parts, output) {
    run('ffmpeg', [
      '-n', '-loglevel', 'error', '-i', clip,
      '-filter_complex', buildFilterGraph(parts), '-map', '[v]', '-map', '[a]',
      '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', output,
    ])
  },
}
