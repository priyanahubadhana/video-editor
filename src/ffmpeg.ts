import { execFileSync, spawnSync } from 'node:child_process'
import type { SpeechPart } from './planner/plan-cuts.ts'
import type { CutSettings } from './settings.ts'

export interface ClipInfo { readonly seconds: number; readonly fps: number }

/** The one place that talks to ffmpeg and ffprobe. */
export interface Ffmpeg {
  probe(clip: string): ClipInfo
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
  let data: unknown
  try { data = JSON.parse(json) } catch { return fail('ffprobe gave unreadable output') }
  const root = isRecord(data) ? data : fail('ffprobe gave unexpected output')
  const stream = Array.isArray(root.streams) ? root.streams[0] : undefined
  if (stream === undefined) return fail('no video stream')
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

export const realFfmpeg: Ffmpeg = {
  probe(clip) {
    const out = execFileSync('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=r_frame_rate,duration:format=duration', '-of', 'json', clip,
    ]).toString()
    return parseProbe(out, clip)
  },
  detectSilence(clip, settings) {
    const run = spawnSync('ffmpeg', [
      '-hide_banner', '-nostats', '-i', clip, '-vn',
      '-af', `silencedetect=noise=${settings.noiseDb}dB:d=${settings.minSilence}`, '-f', 'null', '-',
    ], { encoding: 'utf8' })
    return run.stderr
  },
  render(clip, parts, output) {
    execFileSync('ffmpeg', [
      '-y', '-loglevel', 'error', '-i', clip,
      '-filter_complex', buildFilterGraph(parts), '-map', '[v]', '-map', '[a]',
      '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', output,
    ])
  },
}
