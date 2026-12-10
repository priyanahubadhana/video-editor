import { spawn, spawnSync, type ChildProcess, type SpawnSyncReturns } from 'node:child_process'
import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach } from 'vitest'
import { makeTempDir } from './make-clip.ts'

/** Absolute path of the CLI entry point. */
export const cliPath = resolve(import.meta.dirname, '../cli.ts')

/**
 * How long a CLI run may take in a test before it is stopped. spawnSync blocks the test runner, so vitest's own timeout can never fire
 * while the CLI runs: without this limit a hung CLI (and the tool it started) keeps running after the test is over.
 */
export const CLI_TIMEOUT_MS = 240_000

/**
 * Runs the CLI with these arguments and waits. After `timeoutMs` it is sent SIGTERM (the CLI's own Ctrl+C path, which stops the tool it started and
 * cleans up); the result then has `error.code` ETIMEDOUT. `env` replaces the whole environment when given.
 */
export function runCli(args: readonly string[], options: { readonly cwd: string; readonly env?: NodeJS.ProcessEnv; readonly timeoutMs?: number; readonly cli?: string; readonly killGraceMs?: number }): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd: options.cwd, encoding: 'utf8', timeout: options.timeoutMs ?? CLI_TIMEOUT_MS, killSignal: 'SIGTERM',
    ...(options.env === undefined ? {} : { env: options.env }),
  })
}

const strays = new Set<ChildProcess>()

/** Starts the CLI without waiting; resolves with its exit status. It is stopped after each test if still running. */
export function startCli(args: readonly string[], options: { readonly cwd: string; readonly env?: NodeJS.ProcessEnv }): Promise<number | null> {
  return new Promise((done) => {
    const child = spawn(process.execPath, [cliPath, ...args], { cwd: options.cwd, stdio: 'ignore', ...(options.env === undefined ? {} : { env: options.env }) })
    strays.add(child)
    child.on('close', (status) => { strays.delete(child); done(status) })
  })
}

/** Stops every CLI started with `startCli` that is still running: SIGTERM (its own stop path, which stops its tool), SIGKILL after 5 s. Runs after each test. */
export async function stopStrayClis(): Promise<void> {
  await Promise.all([...strays].map((child) => new Promise<void>((gone) => {
    child.on('close', () => gone())
    const hardKill = setTimeout(() => child.kill('SIGKILL'), 5000)
    child.on('close', () => clearTimeout(hardKill))
    child.kill('SIGTERM')
  })))
}

/** Runs `cut <clip> ...options` in `cwd`; `env` replaces the whole environment when given. */
export function cut(cwd: string, clip: string, ...options: string[]): SpawnSyncReturns<string> {
  return cutWithEnv(cwd, clip, undefined, ...options)
}

export function cutWithEnv(cwd: string, clip: string, env: NodeJS.ProcessEnv | undefined, ...options: string[]): SpawnSyncReturns<string> {
  return runCli(['cut', clip, ...options], { cwd, ...(env === undefined ? {} : { env }) })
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
