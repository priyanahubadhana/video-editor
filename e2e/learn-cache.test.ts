import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writeFakeModel, writeFakeTranscriber } from '../src/testing/fake-transcriber.ts'
import { makeClip } from '../src/testing/make-clip.ts'
import { runCli, useTempDirs } from '../src/testing/run-cli.ts'
import { spoken } from '../src/testing/words.ts'

const talk = [{ kind: 'tone', seconds: 1 }, { kind: 'silence', seconds: 1 }, { kind: 'tone', seconds: 1 }] as const

describe('learn keeps what it measured (end to end, fake transcriber)', () => {
  const tempDir = useTempDirs('learn-cache-e2e-')

  it('keeps each video\'s measures in the cache folder (VE_CACHE_DIR), and a second run learns the same from them', () => {
    const dir = tempDir()
    const refs = join(dir, 'refs')
    mkdirSync(refs)
    makeClip(refs, 'talk.mp4', talk)
    const cache = join(dir, 'cache')
    const env = { ...process.env, VE_PYTHON: writeFakeTranscriber(dir, spoken(['hello'])), VE_WHISPER_MODEL: writeFakeModel(dir), VE_CACHE_DIR: cache }

    const first = runCli(['learn', refs, '--name', 'mine', '--out', join(dir, 'one')], { cwd: dir, env })
    const kept = existsSync(cache) ? readdirSync(cache) : []
    const second = runCli(['learn', refs, '--name', 'mine', '--out', join(dir, 'two')], { cwd: dir, env })

    expect([first.status, second.status], first.stderr + second.stderr).toEqual([0, 0])
    expect(kept).toHaveLength(1)
    expect(readdirSync(cache)).toEqual(kept)
  })
})
