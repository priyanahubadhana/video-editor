import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach } from 'vitest'
import { makeTempDir } from './make-clip.ts'

/** Absolute path of the CLI entry point. */
export const cliPath = resolve(import.meta.dirname, '../cli.ts')

/** Runs the CLI with these arguments (no timeout yet). */
export function runCli(args: readonly string[], options: { readonly cwd: string; readonly env?: NodeJS.ProcessEnv; readonly timeoutMs?: number }): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [cliPath, ...args], { cwd: options.cwd, encoding: 'utf8', ...(options.env === undefined ? {} : { env: options.env }) })
}

/** Runs `cut <clip> ...options` in `cwd`; `env` replaces the whole environment when given. */
export function cut(cwd: string, clip: string, ...options: string[]): SpawnSyncReturns<string> {
  return cutWithEnv(cwd, clip, undefined, ...options)
}

export function cutWithEnv(cwd: string, clip: string, env: NodeJS.ProcessEnv | undefined, ...options: string[]): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [cliPath, 'cut', clip, ...options], { cwd, encoding: 'utf8', ...(env === undefined ? {} : { env }) })
}

/** Runs `caption <video> ...options` in `cwd` with the given variables added to the environment. */
export function caption(cwd: string, video: string, env: Readonly<Record<string, string>>, ...options: string[]): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [cliPath, 'caption', video, ...options], { cwd, encoding: 'utf8', env: { ...process.env, ...env } })
}

/** Call inside a `describe`: returns a function that makes a temp dir and removes all of them after each test. */
export function useTempDirs(prefix: string): () => string {
  const dirs: string[] = []
  afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
  return () => { const dir = makeTempDir(prefix); dirs.push(dir); return dir }
}
