import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, watch, type FSWatcher } from 'node:fs'
import { delimiter, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { makeHangingJoinBin } from '../src/testing/fake-ffmpeg.ts'
import { makeClip } from '../src/testing/make-clip.ts'
import { cliPath, useTempDirs } from '../src/testing/run-cli.ts'

const pause = [{ kind: 'tone', seconds: 1 }, { kind: 'silence', seconds: 2 }, { kind: 'tone', seconds: 1 }] as const

describe('a render that is still running', () => {
  const tempDir = useTempDirs('cut-interrupt-')
  const running: ChildProcess[] = []
  const strays: string[] = []

  afterEach(() => {
    for (const child of running.splice(0)) child.kill('SIGKILL')
    for (const pidFile of strays.splice(0)) if (existsSync(pidFile)) try { process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL') } catch { /* already gone: the good case */ }
  })

  /** Starts the CLI with an ffmpeg that hangs at the final join; resolves once that join has started. */
  async function startHangingCut(dir: string, secondsToStop?: number): Promise<{ child: ChildProcess; exited: Promise<{ status: number | null; stderr: string }> }> {
    const clip = makeClip(dir, 'talk.mp4', pause)
    const bin = makeHangingJoinBin(dir, secondsToStop === undefined ? {} : { secondsToStop })
    const pidFile = join(bin, 'hanging.pid')
    strays.push(pidFile)
    // watch before the CLI starts, so the pid file cannot appear unseen; the fake writes it whole (rename), so the event means it is complete
    const watcher: FSWatcher = watch(bin)
    const pidFileAppeared = new Promise<void>((seen) => {
      watcher.on('change', (_event, name) => { if (name === 'hanging.pid') seen() })
      if (existsSync(pidFile)) seen()
    })
    const child = spawn(process.execPath, [cliPath, 'cut', clip], {
      cwd: dir, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH ?? ''}` },
    })
    running.push(child)
    let stderr = ''
    child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString() })
    const exited = new Promise<{ status: number | null; stderr: string }>((done) => child.on('close', (status) => done({ status, stderr })))
    await Promise.race([
      pidFileAppeared,
      exited.then(({ status }) => { throw new Error(`the CLI exited (${status}) before the render reached the final join: ${stderr}`) }),
    ])
    watcher.close()
    return { child, exited }
  }

  it('is not at its final name yet: no .cut.mp4 exists until the render has finished', async () => {
    const dir = tempDir()

    const { child, exited } = await startHangingCut(dir)

    expect(readdirSync(join(dir, 'out'))).not.toContain('talk.cut.mp4')
    child.kill('SIGKILL')
    await exited
  }, 60_000)

  it.each(['SIGINT', 'SIGTERM'] as const)('%s stops it and leaves nothing behind in the output folder', async (signal) => {
    const dir = tempDir()
    const { child, exited } = await startHangingCut(dir)

    child.kill(signal)
    const { status } = await exited

    expect(status).toBe(signal === 'SIGINT' ? 130 : 143)
    expect(readdirSync(join(dir, 'out'))).toEqual([])
  }, 60_000)

  it('SIGINT waits for ffmpeg to be gone: no ffmpeg of the cut is alive and no work folder is left when the CLI exits', async () => {
    const dir = tempDir()
    const { child, exited } = await startHangingCut(dir, 1)
    const pid = Number(readFileSync(strays[0] ?? '', 'utf8'))

    child.kill('SIGINT')
    await exited

    const alive = (() => { try { process.kill(pid, 0); return true } catch { return false } })()
    expect(alive).toBe(false)
    expect(readdirSync(join(dir, 'out'))).toEqual([])
  }, 60_000)

  it('says which part it is on: "rendering part N of M"', async () => {
    const dir = tempDir()
    const { child, exited } = await startHangingCut(dir)

    child.kill('SIGTERM')
    const { stderr } = await exited

    expect(stderr).toContain('rendering part 1 of 2')
    expect(stderr).toContain('rendering part 2 of 2')
  }, 60_000)
})
