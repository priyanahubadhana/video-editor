import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, watch } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { WORK_TEMP_PREFIX } from '../src/adapters/stale-temp.ts'
import { writeFakeModel, writeHangingCutoutPython, writeHangingPython } from '../src/testing/fake-transcriber.ts'
import { makeVideoOnlyClip } from '../src/testing/make-clip.ts'
import { cliPath, useTempDirs } from '../src/testing/run-cli.ts'

describe('a thumb run that is still looking for faces (Ctrl+C)', () => {
  const tempDir = useTempDirs('thumb-interrupt-')
  const running: ChildProcess[] = []
  const pidFiles: string[] = []

  afterEach(() => {
    for (const child of running.splice(0)) child.kill('SIGKILL')
    for (const pidFile of pidFiles.splice(0)) if (existsSync(pidFile)) try { process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGKILL') } catch { /* already gone: the good case */ }
  })

  it('SIGINT exits 130, stops the face finder and leaves no work folder and nothing in out/', async () => {
    const dir = tempDir()
    const video = makeVideoOnlyClip(dir, 'talk.mp4', 2)
    const pidFile = join(dir, 'hanging.pid')
    pidFiles.push(pidFile)
    const watcher = watch(dir)
    const pidFileAppeared = new Promise<void>((seen) => {
      watcher.on('change', (_event, name) => { if (name === 'hanging.pid') seen() })
      if (existsSync(pidFile)) seen()
    })
    const env = { ...process.env, VE_PYTHON: writeHangingPython(dir), TMPDIR: dir }
    const child = spawn(process.execPath, [cliPath, 'thumb', video, '--title', 'Stop me'], { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'], env })
    running.push(child)
    let stderr = ''
    child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString() })
    const exited = new Promise<number | null>((done) => child.on('close', (status) => done(status)))
    await Promise.race([pidFileAppeared, exited.then((status) => { throw new Error(`the CLI exited (${status}) before looking for faces: ${stderr}`) })])
    watcher.close()
    const pid = Number(readFileSync(pidFile, 'utf8'))

    child.kill('SIGINT')
    const status = await exited

    expect(status).toBe(130)
    expect(stderr).toContain('Stopped by SIGINT')
    expect(() => process.kill(pid, 0)).toThrow()
    expect(existsSync(join(dir, 'out')) ? readdirSync(join(dir, 'out')) : []).toEqual([])
    expect(readdirSync(dir).filter((name) => name.startsWith(WORK_TEMP_PREFIX))).toEqual([])
  }, 60_000)

  it('SIGINT while the person is being cut out exits 130, stops the cutout helper and leaves no work folder and nothing in out/', async () => {
    const dir = tempDir()
    const video = makeVideoOnlyClip(dir, 'talk.mp4', 2)
    const pidFile = join(dir, 'hanging.pid')
    pidFiles.push(pidFile)
    const watcher = watch(dir)
    const pidFileAppeared = new Promise<void>((seen) => {
      watcher.on('change', (_event, name) => { if (name === 'hanging.pid') seen() })
      if (existsSync(pidFile)) seen()
    })
    const env = { ...process.env, VE_PYTHON: writeHangingCutoutPython(dir), VE_FACE_MODEL: writeFakeModel(dir), VE_CUTOUT_MODEL: writeFakeModel(dir), TMPDIR: dir }
    const child = spawn(process.execPath, [cliPath, 'thumb', video, '--title', 'Stop me'], { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'], env })
    running.push(child)
    let stderr = ''
    child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString() })
    const exited = new Promise<number | null>((done) => child.on('close', (status) => done(status)))
    await Promise.race([pidFileAppeared, exited.then((status) => { throw new Error(`the CLI exited (${status}) before cutting out the person: ${stderr}`) })])
    watcher.close()
    const pid = Number(readFileSync(pidFile, 'utf8'))

    child.kill('SIGINT')
    const status = await exited

    expect(status).toBe(130)
    expect(stderr).toContain('Stopped by SIGINT')
    expect(() => process.kill(pid, 0)).toThrow()
    expect(existsSync(join(dir, 'out')) ? readdirSync(join(dir, 'out')) : []).toEqual([])
    expect(readdirSync(dir).filter((name) => name.startsWith(WORK_TEMP_PREFIX))).toEqual([])
  }, 60_000)
})
