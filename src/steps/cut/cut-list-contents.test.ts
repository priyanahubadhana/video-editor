import { isAbsolute, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { CutList } from '../../domain/cut-list.ts'
import { fakeFfmpeg, fakeOutputFolder, fakeEnv } from '../../testing/fakes.ts'
import { runCut } from './cut-command.ts'
import { NORMAL_SETTINGS } from './settings.ts'

describe('the cut list runCut saves', () => {
  it('saves every setting that made the cuts in the cut list', async () => {
    const output = fakeOutputFolder<CutList>()

    await runCut('inbox/talk.mp4', { settings: NORMAL_SETTINGS, outDir: 'out' }, fakeEnv({ output, ffmpeg: fakeFfmpeg() }))

    expect(output.saved[0]).toMatchObject({ style: 'normal', noiseDb: -35, minSilence: 0.5, padding: 0.12, joinFadeSeconds: 0.01 })
  })

  it('saves the source as an absolute path, so the cut list still finds it from another folder', async () => {
    const output = fakeOutputFolder<CutList>()

    await runCut(join('inbox', 'talk.mp4'), { settings: NORMAL_SETTINGS, outDir: 'out' }, fakeEnv({ output, ffmpeg: fakeFfmpeg() }))

    const source = output.saved[0]?.source ?? ''
    expect(isAbsolute(source)).toBe(true)
    expect(source.endsWith(join('inbox', 'talk.mp4'))).toBe(true)
  })
})
