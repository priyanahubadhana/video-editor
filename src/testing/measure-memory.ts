import { spawn } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'

export interface MeasuredRun { readonly status: number | null; readonly stderr: string; readonly peakFfmpegMegabytes: number }

/** Peak resident memory (VmHWM) in MB of a process, or 0 when it is gone or this is not Linux. */
function peakOf(pid: string): number {
  try {
    const match = /VmHWM:\s+(\d+) kB/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))
    return match === null ? 0 : Number(match[1]) / 1024
  } catch { return 0 }
}

/** pids of running ffmpeg processes whose command line mentions `marker`. */
function ffmpegPidsMentioning(marker: string): string[] {
  return readdirSync('/proc').filter((pid) => {
    if (!/^\d+$/.test(pid)) return false
    try {
      return readFileSync(`/proc/${pid}/comm`, 'utf8').trim() === 'ffmpeg' && readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes(marker)
    } catch { return false }
  })
}

/** Runs a command and samples /proc every 20 ms; the peak is the largest memory any ffmpeg touching `marker` reached. Linux only. */
export function runMeasuringFfmpegMemory(command: string, args: readonly string[], cwd: string, marker: string): Promise<MeasuredRun> {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    let peak = 0
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString() })
    const timer = setInterval(() => {
      for (const pid of ffmpegPidsMentioning(marker)) peak = Math.max(peak, peakOf(pid))
    }, 20)
    child.on('close', (status) => { clearInterval(timer); done({ status, stderr, peakFfmpegMegabytes: peak }) })
  })
}
