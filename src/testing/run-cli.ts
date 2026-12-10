import { spawn, spawnSync, type ChildProcess, type SpawnSyncReturns } from 'node:child_process'
import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach } from 'vitest'
import { makeTempDir } from './make-clip.ts'
import { signalGroup } from './process-group.ts'

/** Absolute path of the CLI entry point. */
export const cliPath = resolve(import.meta.dirname, '../cli.ts')

/**
 * How long a CLI run may take in a test before it is stopped. spawnSync blocks the test runner, so vitest's own timeout can never fire
 * while the CLI runs: without this limit a hung CLI (and the tool it started) keeps running after the test is over.
 */
export const CLI_TIMEOUT_MS = 240_000

/** How long a CLI that was sent SIGTERM may take to stop before it (and everything it started) is sent SIGKILL. */
export const CLI_KILL_GRACE_MS = 5000

const supervisorPath = resolve(import.meta.dirname, 'cli-supervisor.ts')

/**
 * Runs the CLI with these arguments and waits. After `timeoutMs` it is sent SIGTERM (the CLI's own Ctrl+C path, which stops the tool it started and
 * cleans up), and after `killGraceMs` more, SIGKILL; both go to its whole process group, so a CLI that ignores SIGTERM and the python/ffmpeg it started die too.
 * A run that hit the limit has `error.code` ETIMEDOUT and status null, never a pass. `env` replaces the whole environment when given; `cli` replaces the CLI script.
 */
export function runCli(args: readonly string[], options: { readonly cwd: string; readonly env?: NodeJS.ProcessEnv; readonly timeoutMs?: number; readonly cli?: string; readonly killGraceMs?: number }): SpawnSyncReturns<string> {
  const timeoutMs = options.timeoutMs ?? CLI_TIMEOUT_MS
  const graceMs = options.killGraceMs ?? CLI_KILL_GRACE_MS
  const outer = spawnSync(process.execPath, [supervisorPath, String(timeoutMs), String(graceMs), options.cli ?? cliPath, ...args], {
    cwd: options.cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: timeoutMs + graceMs + 10_000, killSignal: 'SIGKILL',
    ...(options.env === undefined ? {} : { env: options.env }),
  })
  const report = parseReport(outer.stdout)
  if (report === undefined) return { ...outer, status: null, error: outer.error ?? Object.assign(new Error('the CLI supervisor gave no answer'), { code: 'ETIMEDOUT' }) }
  const timedOut = report.timedOut
  return {
    pid: outer.pid, output: [null, report.stdout, report.stderr], stdout: report.stdout, stderr: report.stderr,
    status: timedOut ? null : report.status, signal: report.signal as NodeJS.Signals | null,
    ...(timedOut ? { error: Object.assign(new Error('spawnSync timed out'), { code: 'ETIMEDOUT' }) } : {}),
  }
}

function parseReport(text: string): { status: number | null; signal: string | null; stdout: string; stderr: string; timedOut: boolean } | undefined {
  try { return JSON.parse(text) as { status: number | null; signal: string | null; stdout: string; stderr: string; timedOut: boolean } } catch { return undefined }
}

const strays = new Set<ChildProcess>()

/** Starts the CLI without waiting; resolves with its exit status. It is stopped after each test if still running. */
export function startCli(args: readonly string[], options: { readonly cwd: string; readonly env?: NodeJS.ProcessEnv; readonly cli?: string }): Promise<number | null> {
  return new Promise((done) => {
    const child = spawn(process.execPath, [options.cli ?? cliPath, ...args], { cwd: options.cwd, stdio: 'ignore', detached: true, ...(options.env === undefined ? {} : { env: options.env }) })
    strays.add(child)
    child.on('close', (status) => { strays.delete(child); done(status) })
  })
}

/** Stops every CLI started with `startCli` that is still running: SIGTERM (its own stop path, which stops its tool), SIGKILL after the grace period, both to its whole process group. Runs after each test. */
export async function stopStrayClis(killGraceMs: number = CLI_KILL_GRACE_MS): Promise<void> {
  await Promise.all([...strays].map((child) => new Promise<void>((gone) => {
    child.on('close', () => gone())
    // test-guard-reason: owner approved time limit and SIGKILL grace timers to stop frozen CLIs (decision 10 Dec 2026)
    const hardKill = setTimeout(() => signalGroup(child.pid, 'SIGKILL'), killGraceMs)
    child.on('close', () => { clearTimeout(hardKill); signalGroup(child.pid, 'SIGKILL') })
    signalGroup(child.pid, 'SIGTERM')
  })))
}

/** Runs `cut <clip> ...options` in `cwd`; `env` replaces the whole environment when given. */
export function cut(cwd: string, clip: string, ...options: string[]): SpawnSyncReturns<string> {
  return cutWithEnv(cwd, clip, undefined, ...options)
}

export function cutWithEnv(cwd: string, clip: string, env: NodeJS.ProcessEnv | undefined, ...options: string[]): SpawnSyncReturns<string> {
  return runCli(['cut', clip, ...options], { cwd, ...(env === undefined ? {} : { env }) })
}

/** Runs `zoom <video> ...options` in `cwd`. */
export function zoom(cwd: string, video: string, ...options: string[]): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [cliPath, 'zoom', video, ...options], { cwd, encoding: 'utf8' })
}

/** Runs `caption <video> ...options` in `cwd` with the given variables added to the environment. */
export function caption(cwd: string, video: string, env: Readonly<Record<string, string>>, ...options: string[]): SpawnSyncReturns<string> {
  return runCli(['caption', video, ...options], { cwd, env: { ...process.env, ...env } })
}

/** Call inside a `describe`: returns a function that makes a temp dir and removes all of them after each test. */
export function useTempDirs(prefix: string): () => string {
  const dirs: string[] = []
  afterEach(async () => {
    await stopStrayClis()
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })
  return () => { const dir = makeTempDir(prefix); dirs.push(dir); return dir }
}
