import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { writeFakeModel, writeHangingPython } from './fake-transcriber.ts'
import { makeClip } from './make-clip.ts'
import { runCli, useTempDirs } from './run-cli.ts'

describe('runCli (the e2e helper)', () => {
  const tempDir = useTempDirs('run-cli-')
  const pidFiles: string[] = []

  afterEach(() => {
    for (const pidFile of pidFiles.splice(0)) if (existsSync(pidFile)) try { process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL') } catch { /* already gone: the good case */ }
  })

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
})
