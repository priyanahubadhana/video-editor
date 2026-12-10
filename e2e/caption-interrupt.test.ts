import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, watch } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { writeFakeModel, writeHangingPython } from '../src/testing/fake-transcriber.ts'
import { makeClip } from '../src/testing/make-clip.ts'
import { cliPath, useTempDirs } from '../src/testing/run-cli.ts'

describe('a caption run that is still listening (Ctrl+C)', () => {
  const tempDir = useTempDirs('caption-interrupt-')
  const running: ChildProcess[] = []
  const pidFiles: string[] = []

  afterEach(() => {
    for (const child of running.splice(0)) child.kill('SIGKILL')
    for (const pidFile of pidFiles.splice(0)) if (existsSync(pidFile)) try { process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL') } catch { /* already gone: the good case */ }
  })

  /** Starts the CLI with a Python that hangs; resolves once the transcriber is running. TMPDIR points inside `dir`, so its work folder can be looked for. */
  async function startHangingCaption(dir: string): Promise<{ child: ChildProcess; exited: Promise<{ status: number | null; stderr: string }>; pid: number }> {
    const video = makeClip(dir, 'talk.mp4', [{ kind: 'tone', seconds: 1 }])
    const pidFile = join(dir, 'hanging.pid')
    pidFiles.push(pidFile)
    const watcher = watch(dir)
    const pidFileAppeared = new Promise<void>((seen) => {
      watcher.on('change', (_event, name) => { if (name === 'hanging.pid') seen() })
      if (existsSync(pidFile)) seen()
    })
    const env = { ...process.env, VE_PYTHON: writeHangingPython(dir), VE_WHISPER_MODEL: writeFakeModel(dir), TMPDIR: dir }
    const child = spawn(process.execPath, [cliPath, 'caption', video], { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'], env })
    running.push(child)
    let stderr = ''
    child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString() })
    const exited = new Promise<{ status: number | null; stderr: string }>((done) => child.on('close', (status) => done({ status, stderr })))
    await Promise.race([pidFileAppeared, exited.then(({ status }) => { throw new Error(`the CLI exited (${status}) before listening: ${stderr}`) })])
    watcher.close()
    return { child, exited, pid: Number(readFileSync(pidFile, 'utf8')) }
  }

  it.each(['SIGINT', 'SIGTERM'] as const)('%s exits like cut does, stops the transcriber and leaves no work folder and nothing in out/', async (signal) => {
    const dir = tempDir()
    const { child, exited, pid } = await startHangingCaption(dir)

    child.kill(signal)
    const { status, stderr } = await exited

    expect(status).toBe(signal === 'SIGINT' ? 130 : 143)
    expect(stderr).toContain(`Stopped by ${signal}`)
    expect(() => process.kill(pid, 0)).toThrow()
    expect(existsSync(join(dir, 'out')) ? readdirSync(join(dir, 'out')) : []).toEqual([])
    expect(readdirSync(dir).filter((name) => name.startsWith('captions-'))).toEqual([])
  }, 60_000)
})
