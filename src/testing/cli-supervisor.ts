/**
 * Runs one CLI for `runCli` without blocking, so a time limit can be enforced even on a CLI that ignores SIGTERM.
 * Usage: node cli-supervisor.ts <timeoutMs> <graceMs> <script> [args...]. The CLI runs in its own process group: SIGTERM at the limit,
 * SIGKILL for the whole group after the grace period (and when the CLI exits, for anything it left behind).
 * Prints one JSON line on stdout: { status, signal, stdout, stderr, timedOut }.
 */
import { spawn } from 'node:child_process'
import { signalGroup } from './process-group.ts'

const [timeoutMs, graceMs, script, ...args] = process.argv.slice(2)
const child = spawn(process.execPath, [script ?? '', ...args], { detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
let stdout = ''
let stderr = ''
let timedOut = false
child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString() })
child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString() })
let hardKill: NodeJS.Timeout | undefined
// test-guard-reason: owner approved time limit and SIGKILL grace timers to stop frozen CLIs (decision 10 Dec 2026)
const limit = setTimeout(() => {
  timedOut = true
  signalGroup(child.pid, 'SIGTERM')
  // test-guard-reason: owner approved time limit and SIGKILL grace timers to stop frozen CLIs (decision 10 Dec 2026)
  hardKill = setTimeout(() => signalGroup(child.pid, 'SIGKILL'), Number(graceMs))
}, Number(timeoutMs))
let status: number | null = null
let signal: string | null = null
let reported = false
const report = (): void => {
  if (reported) return
  reported = true
  clearTimeout(limit)
  clearTimeout(hardKill)
  process.stdout.write(JSON.stringify({ status, signal, stdout, stderr, timedOut }))
}
child.on('exit', (code, sig) => {
  status = code
  signal = sig
  signalGroup(child.pid, 'SIGKILL')
  child.stdout.destroy()
  child.stderr.destroy()
})
child.on('close', report)
