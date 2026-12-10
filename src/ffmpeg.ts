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

export function buildFilterGraph(parts: readonly SpeechPart[]): string {
  const branches = parts.map((p, i) =>
    `[0:v]trim=start=${p.start}:end=${p.end},setpts=PTS-STARTPTS[v${i}];` +
    `[0:a]atrim=start=${p.start}:end=${p.end},asetpts=PTS-STARTPTS[a${i}]`)
  const inputs = parts.map((_, i) => `[v${i}][a${i}]`).join('')
  return `${branches.join(';')};${inputs}concat=n=${parts.length}:v=1:a=1[v][a]`
}

export const realFfmpeg: Ffmpeg = {
  probe(clip) {
    const out = execFileSync('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=r_frame_rate:format=duration', '-of', 'json', clip,
    ]).toString()
    const json = JSON.parse(out) as { streams: { r_frame_rate: string }[]; format: { duration: string } }
    const [num, den] = (json.streams[0]?.r_frame_rate ?? '25/1').split('/').map(Number)
    return { seconds: Number(json.format.duration), fps: (num ?? 25) / (den ?? 1) }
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
