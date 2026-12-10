import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface ToneOrSilence { readonly kind: 'tone' | 'silence'; readonly seconds: number
  /** Multiplies the tone level (default 1; the base sine peaks at -18 dB). */
  readonly volume?: number
}

export function makeTempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix))
}

/** Writes a test clip (25 fps unless told otherwise; testsrc video + tone/silence audio in the given order) and returns its path. */
export function makeClip(
  dir: string, name: string, pieces: readonly ToneOrSilence[], options: { readonly videoSeconds?: number; /** The lavfi video source to use instead of the default test pattern (25 fps, 320x180 as the default). */ readonly videoSource?: string; /** Frame rate as ffmpeg writes it, e.g. `30000/1001`. Default 25. */ readonly fps?: string; /** Pixel format; odd picture sizes need `yuv444p` (yuv420p cannot hold them). Default yuv420p. */ readonly pixFmt?: string } = {},
): string {
  const total = options.videoSeconds ?? pieces.reduce((sum, piece) => sum + piece.seconds, 0)
  const audioInputs = pieces.flatMap((piece) => [
    '-f', 'lavfi', '-t', String(piece.seconds), '-i',
    piece.kind === 'tone' ? `sine=frequency=440:sample_rate=48000,volume=${piece.volume ?? 1}` : 'anullsrc=r=48000:cl=mono',
  ])
  const concatInputs = pieces.map((_, i) => `[${i + 1}:a]`).join('')
  const path = join(dir, name)
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'lavfi', '-t', String(total), '-i', options.videoSource ?? `testsrc=size=320x180:rate=${options.fps ?? '25'}`,
    ...audioInputs,
    '-filter_complex', `${concatInputs}concat=n=${pieces.length}:v=0:a=1[a]`,
    '-map', '0:v', '-map', '[a]',
    '-c:v', 'libx264', '-pix_fmt', options.pixFmt ?? 'yuv420p', '-c:a', 'aac', path,
  ])
  return path
}

/** Container duration in seconds, read with ffprobe. */
export function probeSeconds(path: string): number {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path])
  return Number(out.toString().trim())
}

/** Duration in seconds of one stream (`v` or `a`), read with ffprobe. */
export function probeStreamSeconds(path: string, stream: 'v' | 'a'): number {
  const out = execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', `${stream}:0`, '-show_entries', 'stream=duration', '-of', 'csv=p=0', path,
  ])
  return Number(out.toString().trim())
}

/** Writes a 25 fps test clip with a video track and no audio track at all, and returns its path. */
export function makeVideoOnlyClip(dir: string, name: string, seconds: number): string {
  const path = join(dir, name)
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-f', 'lavfi', '-t', String(seconds), '-i', 'testsrc=size=320x180:rate=25',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path,
  ])
  return path
}

/** Writes a clip with an audio track only (no video); the file type follows `name` (.wav, .mp3). */
export function makeAudioOnlyClip(dir: string, name: string, seconds: number): string {
  const path = join(dir, name)
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-f', 'lavfi', '-t', String(seconds), '-i', 'sine=frequency=440:sample_rate=48000', path,
  ])
  return path
}

/** Writes an .mp3 with a tone and a cover picture attached (an attached picture, not a real video track). */
export function makeMp3WithCoverArt(dir: string, name: string, seconds: number): string {
  const path = join(dir, name)
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'lavfi', '-t', String(seconds), '-i', 'sine=frequency=440:sample_rate=48000',
    '-f', 'lavfi', '-i', 'color=c=red:size=64x64:d=1',
    '-map', '0:a', '-map', '1:v', '-frames:v', '1', '-c:a', 'libmp3lame', '-c:v', 'mjpeg',
    '-disposition:v', 'attached_pic', path,
  ])
  return path
}

/**
 * Writes a long, large-frame 25 fps clip cheaply: encodes 5 s of video once with a fast preset,
 * loops it with stream copy, and muxes it with the tone/silence audio of `pieces`. Returns its path.
 */
export function makeLongClip(
  dir: string, name: string, pieces: readonly ToneOrSilence[], size: { readonly width: number; readonly height: number },
): string {
  const total = pieces.reduce((sum, piece) => sum + piece.seconds, 0)
  const loopSeconds = 5
  const base = makeClipVideoOnly(dir, `${name}.loop.mp4`, loopSeconds, size)
  const audio = join(dir, `${name}.audio.m4a`)
  const audioInputs = pieces.flatMap((piece) => [
    '-f', 'lavfi', '-t', String(piece.seconds), '-i',
    piece.kind === 'tone' ? `sine=frequency=440:sample_rate=48000,volume=${piece.volume ?? 1}` : 'anullsrc=r=48000:cl=mono',
  ])
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', ...audioInputs,
    '-filter_complex', `${pieces.map((_, i) => `[${i}:a]`).join('')}concat=n=${pieces.length}:v=0:a=1[a]`,
    '-map', '[a]', '-c:a', 'aac', audio,
  ])
  const path = join(dir, name)
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-stream_loop', String(Math.ceil(total / loopSeconds)), '-i', base, '-i', audio,
    '-map', '0:v', '-map', '1:a', '-c', 'copy', '-t', String(total), path,
  ])
  return path
}

function makeClipVideoOnly(dir: string, name: string, seconds: number, size: { readonly width: number; readonly height: number }): string {
  const path = join(dir, name)
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-f', 'lavfi', '-t', String(seconds),
    '-i', `testsrc2=size=${size.width}x${size.height}:rate=25`,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', path,
  ])
  return path
}

/** Adds a second, stereo, never-silent audio track after the clip's own (mono) one; returns the new file's path. flagged as the default one, so ffmpeg picks it unless told otherwise. */
export function addDecoyAudioTrack(dir: string, clip: string, name: string, seconds: number): string {
  const path = join(dir, name)
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', clip,
    '-f', 'lavfi', '-t', String(seconds), '-i', 'sine=frequency=220:sample_rate=48000,aformat=channel_layouts=stereo',
    '-map', '0:v', '-map', '0:a', '-map', '1:a', '-disposition:a:0', '0', '-disposition:a:1', 'default', '-c:v', 'copy', '-c:a', 'aac', path,
  ])
  return path
}

/** Channel count of the first audio stream, read with ffprobe. */
export function probeAudioChannels(path: string): number {
  const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels', '-of', 'csv=p=0', path])
  return Number(out.toString().trim())
}
