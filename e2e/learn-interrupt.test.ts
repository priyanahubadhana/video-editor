import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, watch, type FSWatcher } from 'node:fs'
import { delimiter, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { makeHangingBin } from '../src/testing/fake-ffmpeg.ts'
import { writeFakeModel, writeFakeTranscriber } from '../src/testing/fake-transcriber.ts'
import { makeClip } from '../src/testing/make-clip.ts'
import { signalGroup } from '../src/testing/process-group.ts'
import { cliPath, useTempDirs } from '../src/testing/run-cli.ts'
import { spoken } from '../src/testing/words.ts'

const talk = [{ kind: 'tone', seconds: 1 }, { kind: 'silence', seconds: 1 }, { kind: 'tone', seconds: 1 }] as const

describe('a learn that is still measuring', () => {
  const tempDir = useTempDirs('learn-interrupt-')
  const running: ChildProcess[] = []
  const strays: string[] = []

  afterEach(() => {
    for (const child of running.splice(0)) { signalGroup(child.pid, 'SIGKILL'); child.kill('SIGKILL') }
    for (const pidFile of strays.splice(0)) if (existsSync(pidFile)) try { process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL') } catch { /* already gone: the good case */ }
  })

  /**
   * Starts `learn` on a folder of one clip with an ffmpeg that hangs on the call matching `trigger` (by default while looking for shot changes, scdet);
   * resolves once that run has started. `asTerminal` starts it in its own process group, as a terminal does, so Ctrl+C can reach it and its ffmpeg together.
   */
  async function startHangingLearn(dir: string, { trigger = "args.some((arg) => arg.includes('scdet'))", asTerminal = false } = {}): Promise<{ child: ChildProcess; exited: Promise<{ status: number | null; stderr: string }> }> {
    const refs = join(dir, 'refs')
    mkdirSync(refs)
    makeClip(refs, 'talk.mp4', talk)
    const bin = makeHangingBin(dir, trigger, { quietOnInterrupt: asTerminal })
    const pidFile = join(bin, 'hanging.pid')
    strays.push(pidFile)
    // watch before the CLI starts, so the pid file cannot appear unseen; the fake writes it whole (rename), so the event means it is complete
    const watcher: FSWatcher = watch(bin)
    const pidFileAppeared = new Promise<void>((seen) => {
      watcher.on('change', (_event, name) => { if (name === 'hanging.pid') seen() })
      if (existsSync(pidFile)) seen()
    })
    const env = { ...process.env, VE_PYTHON: writeFakeTranscriber(dir, spoken(['hello'])), VE_WHISPER_MODEL: writeFakeModel(dir), PATH: `${bin}${delimiter}${process.env.PATH ?? ''}` }
    const child = spawn(process.execPath, [cliPath, 'learn', refs, '--name', 'mine', '--out', join(dir, 'styles')], { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'], env, detached: asTerminal })
    running.push(child)
    let stderr = ''
    child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString() })
    const exited = new Promise<{ status: number | null; stderr: string }>((done) => child.on('close', (status) => done({ status, stderr })))
    await Promise.race([
      pidFileAppeared,
      exited.then(({ status }) => { throw new Error(`the CLI exited (${status}) before measuring started: ${stderr}`) }),
    ])
    watcher.close()
    return { child, exited }
  }

  it('SIGINT stops it at once (the hanging ffmpeg is stopped, not waited for), and the video is not called broken', async () => {
    const dir = tempDir()
    const { child, exited } = await startHangingLearn(dir)

    child.kill('SIGINT')
    const { status, stderr } = await exited

    expect(status, stderr).toBe(130)
    expect(stderr).not.toMatch(/could not be read|broken/)
    expect(existsSync(join(dir, 'fake-bin/ran-to-the-end'))).toBe(false)
    expect(existsSync(join(dir, 'styles')) ? readdirSync(join(dir, 'styles')) : []).toEqual([])
  }, 60_000)

  it('Ctrl+C in the terminal (SIGINT to the whole process group) during a frame read stops it, and the video is not called broken or skipped', async () => {
    const dir = tempDir()
    const { child, exited } = await startHangingLearn(dir, { trigger: "args.includes('rawvideo')", asTerminal: true })

    signalGroup(child.pid, 'SIGINT')
    const { status, stderr } = await exited

    expect(status, stderr).toBe(130)
    expect(stderr).toMatch(/Stopped by SIGINT/)
    expect(stderr).not.toMatch(/could not be read|broken|Skipping|not a video/)
    expect(existsSync(join(dir, 'fake-bin/ran-to-the-end'))).toBe(false)
    expect(existsSync(join(dir, 'styles')) ? readdirSync(join(dir, 'styles')) : []).toEqual([])
  }, 60_000)
})
