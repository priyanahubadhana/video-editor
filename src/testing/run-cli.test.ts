import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { writeFakeModel, writeHangingPython } from './fake-transcriber.ts'
import { writeSpinningCli } from './spinning-cli.ts'
import { makeClip } from './make-clip.ts'
import { runCli, startCli, stopStrayClis, useTempDirs } from './run-cli.ts'
import { waitForFile } from './wait-for-file.ts'

describe('runCli (the e2e helper)', () => {
  const tempDir = useTempDirs('run-cli-')
  const pidFiles: string[] = []

  afterEach(() => {
    for (const pidFile of pidFiles.splice(0)) if (existsSync(pidFile)) try { process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL') } catch { /* already gone: the good case */ }
  })

  it('reports a CLI that exited even when a helper it started in its own process group still holds the output pipe', () => {
    const dir = tempDir()
    pidFiles.push(join(dir, 'escaped.pid'))
    const script = join(dir, 'leaving-cli.mjs')
    writeFileSync(script, `
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
const escaped = spawn(process.execPath, ['-e', 'require("node:net").createServer().listen(0)'], { detached: true, stdio: ['ignore', 'inherit', 'inherit'] })
escaped.unref()
writeFileSync(${JSON.stringify(join(dir, 'escaped.pid'))}, String(escaped.pid))
process.stdout.write('left')
`)

    const result = runCli([], { cwd: dir, cli: script, timeoutMs: 30_000 })

    expect(result.error).toBeUndefined()
    expect(result.status).toBe(0)
    expect(result.stdout).toBe('left')
  }, 60_000)

  it('stops the CLI and the tool it started when the CLI runs past its time limit', () => {
    const dir = tempDir()
    const video = makeClip(dir, 'talk.mp4', [{ kind: 'tone', seconds: 1 }])
    pidFiles.push(join(dir, 'hanging.pid'))
    const env = { ...process.env, VE_PYTHON: writeHangingPython(dir), VE_WHISPER_MODEL: writeFakeModel(dir) }

    const result = runCli(['caption', video], { cwd: dir, env, timeoutMs: 1500 })

    expect((result.error as NodeJS.ErrnoException | undefined)?.code).toBe('ETIMEDOUT')
    const pid = Number(readFileSync(join(dir, 'hanging.pid'), 'utf8'))
    expect(() => process.kill(pid, 0)).toThrow()
  }, 60_000)

  it('kills a CLI that ignores SIGTERM and spins, and the helper it started, after the grace period; the run is reported as timed out', async () => {
    const dir = tempDir()
    pidFiles.push(join(dir, 'spinner.pid'), join(dir, 'helper.pid'))

    const result = runCli([], { cwd: dir, cli: writeSpinningCli(dir), timeoutMs: 1500, killGraceMs: 500 })

    expect((result.error as NodeJS.ErrnoException | undefined)?.code).toBe('ETIMEDOUT')
    for (const name of ['spinner.pid', 'helper.pid']) {
      const pid = Number(readFileSync(join(dir, name), 'utf8'))
      expect(isRunning(pid), name).toBe(false)
    }
  }, 60_000)

  it('stops a CLI that was started without waiting, and the tool it started, when the test is over', async () => {
    const dir = tempDir()
    const video = makeClip(dir, 'talk.mp4', [{ kind: 'tone', seconds: 1 }])
    pidFiles.push(join(dir, 'hanging.pid'))
    const env = { ...process.env, VE_PYTHON: writeHangingPython(dir), VE_WHISPER_MODEL: writeFakeModel(dir) }
    void startCli(['caption', video], { cwd: dir, env })
    await waitForFile(join(dir, 'hanging.pid'))
    const pid = Number(readFileSync(join(dir, 'hanging.pid'), 'utf8'))

    await stopStrayClis()

    expect(() => process.kill(pid, 0)).toThrow()
  }, 60_000)
})

describe('stopStrayClis (the e2e helper)', () => {
  const tempDir = useTempDirs('stray-cli-')
  const pidFiles: string[] = []

  afterEach(() => {
    for (const pidFile of pidFiles.splice(0)) if (existsSync(pidFile)) try { process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL') } catch { /* already gone: the good case */ }
  })

  it('kills a started CLI that ignores SIGTERM and spins, and the helper it started', async () => {
    const dir = tempDir()
    pidFiles.push(join(dir, 'spinner.pid'), join(dir, 'helper.pid'))
    void startCli([], { cwd: dir, cli: writeSpinningCli(dir) })
    await waitForFile(join(dir, 'spinner.pid'))

    await stopStrayClis(500)

    for (const name of ['spinner.pid', 'helper.pid']) {
      const pid = Number(readFileSync(join(dir, name), 'utf8'))
      expect(isRunning(pid), name).toBe(false)
    }
  }, 60_000)
})

/** Alive and not a zombie: a killed orphan stays listed as a zombie until the init process clears it, which is as good as gone. */
function isRunning(pid: number): boolean {
  try { return !/^\d+ \(.*\) Z/.test(readFileSync(`/proc/${pid}/stat`, 'utf8')) } catch { return false }
}
