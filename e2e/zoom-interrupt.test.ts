import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, watch, type FSWatcher } from 'node:fs'
import { delimiter, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { makeHangingZoomBin } from '../src/testing/fake-ffmpeg.ts'
import { makeClip } from '../src/testing/make-clip.ts'
import { cliPath, cut, useTempDirs } from '../src/testing/run-cli.ts'

const pause = [{ kind: 'tone', seconds: 1 }, { kind: 'silence', seconds: 2 }, { kind: 'tone', seconds: 1 }] as const
const CUT_FILES = ['talk.cut.json', 'talk.cut.mp4']

describe('a zoom render that is still running', () => {
  const tempDir = useTempDirs('zoom-interrupt-')
  const running: ChildProcess[] = []
  const strays: string[] = []

  afterEach(() => {
    for (const child of running.splice(0)) child.kill('SIGKILL')
    for (const pidFile of strays.splice(0)) if (existsSync(pidFile)) try { process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL') } catch { /* already gone: the good case */ }
  })

  /** Cuts a clip for real, then starts `zoom` on it with an ffmpeg that hangs in the zoom pass; resolves once that pass has started. */
  async function startHangingZoom(dir: string, secondsToStop?: number): Promise<{ child: ChildProcess; exited: Promise<{ status: number | null; stderr: string }> }> {
    expect(cut(dir, makeClip(dir, 'talk.mp4', pause)).status).toBe(0)
    // the CLI's own temp files go to a folder of this test, so a work folder left behind can be seen
    mkdirSync(join(dir, 'scratch'))
    const bin = makeHangingZoomBin(dir, secondsToStop === undefined ? {} : { secondsToStop })
    const pidFile = join(bin, 'hanging.pid')
    strays.push(pidFile)
    // watch before the CLI starts, so the pid file cannot appear unseen; the fake writes it whole (rename), so the event means it is complete
    const watcher: FSWatcher = watch(bin)
    const pidFileAppeared = new Promise<void>((seen) => {
      watcher.on('change', (_event, name) => { if (name === 'hanging.pid') seen() })
      if (existsSync(pidFile)) seen()
    })
    const child = spawn(process.execPath, [cliPath, 'zoom', join(dir, 'out/talk.cut.mp4')], {
      cwd: dir, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, TMPDIR: join(dir, 'scratch'), TEMP: join(dir, 'scratch'), TMP: join(dir, 'scratch'), PATH: `${bin}${delimiter}${process.env.PATH ?? ''}` },
    })
    running.push(child)
    let stderr = ''
    child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString() })
    const exited = new Promise<{ status: number | null; stderr: string }>((done) => child.on('close', (status) => done({ status, stderr })))
    await Promise.race([
      pidFileAppeared,
      exited.then(({ status }) => { throw new Error(`the CLI exited (${status}) before the zoom pass started: ${stderr}`) }),
    ])
    watcher.close()
    return { child, exited }
  }

  it.each(['SIGINT', 'SIGTERM'] as const)('%s stops it and leaves no zoom file, partial or finished, in the output folder', async (signal) => {
    const dir = tempDir()
    const { child, exited } = await startHangingZoom(dir)

    child.kill(signal)
    const { status } = await exited

    expect(status).toBe(signal === 'SIGINT' ? 130 : 143)
    expect(readdirSync(join(dir, 'out')).sort()).toEqual(CUT_FILES)
    expect(existsSync(join(dir, 'fake-bin/ran-to-the-end'))).toBe(false)
  }, 60_000)

  it('SIGINT waits for ffmpeg to be gone: no ffmpeg of the zoom is alive and no work folder is left when the CLI exits', async () => {
    const dir = tempDir()
    const { child, exited } = await startHangingZoom(dir, 1)
    const pid = Number(readFileSync(strays[0] ?? '', 'utf8'))

    child.kill('SIGINT')
    await exited

    const alive = (() => { try { process.kill(pid, 0); return true } catch { return false } })()
    expect(alive).toBe(false)
    expect(readdirSync(join(dir, 'out')).sort()).toEqual(CUT_FILES)
    expect(readdirSync(join(dir, 'scratch'))).toEqual([])
  }, 60_000)
})
