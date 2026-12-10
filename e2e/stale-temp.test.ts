import { existsSync, mkdirSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runCli, useTempDirs } from '../src/testing/run-cli.ts'

/** 1 January 2000: far older than a day, whatever day the test runs. */
const LONG_AGO = 946_684_800

describe('stale temp folders at startup', () => {
  const tempDir = useTempDirs('stale-temp-e2e-')

  it('removes a long-abandoned captions-/zoom- folder from the temp folder on every run, and leaves other folders', () => {
    const dir = tempDir()
    const tmp = join(dir, 'tmp')
    mkdirSync(tmp)
    const stale = [join(tmp, 'captions-dead'), join(tmp, 'zoom-dead')]
    const other = join(tmp, 'other-dead')
    for (const path of [...stale, other]) { mkdirSync(path); utimesSync(path, LONG_AGO, LONG_AGO) }

    // a run with no arguments only prints usage; the clean-up must not wait for a real job
    runCli([], { cwd: dir, env: { ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp }, timeoutMs: 30_000 })

    expect(stale.map(existsSync)).toEqual([false, false])
    expect(existsSync(other)).toBe(true)
  })
})
