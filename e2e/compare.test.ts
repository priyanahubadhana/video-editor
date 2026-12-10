import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writeFakeModel, writeFakeTranscriber } from '../src/testing/fake-transcriber.ts'
import { makeClip, type ToneOrSilence } from '../src/testing/make-clip.ts'
import { runCli, useTempDirs } from '../src/testing/run-cli.ts'
import { spoken } from '../src/testing/words.ts'

const sha = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex')

/** A still, busy picture: a punch-in on it is plain to see, and nothing else moves. */
const STILL_SOURCE = 'testsrc2=size=320x180:rate=25,trim=end_frame=1,loop=loop=-1:size=1,setpts=N/25/TB'

/** Five stretches of "speech" with pauses long enough for every built-in style to cut (see e2e/learn.test.ts for why each style starts at its own length). */
const talk = (first: number): readonly ToneOrSilence[] => [
  { kind: 'tone', seconds: first }, { kind: 'silence', seconds: 1 }, { kind: 'tone', seconds: 1.6 }, { kind: 'silence', seconds: 1.2 },
  { kind: 'tone', seconds: 1.4 }, { kind: 'silence', seconds: 1 }, { kind: 'tone', seconds: 1.8 }, { kind: 'silence', seconds: 1.12 }, { kind: 'tone', seconds: 1.2 },
]

describe('compare (end to end, fake transcriber)', () => {
  const tempDir = useTempDirs('compare-e2e-')

  it('scores a video edited in a style high against that style and clearly lower against the other, and says which way it is off', () => {
    const dir = tempDir()
    const env = { ...process.env, VE_PYTHON: writeFakeTranscriber(dir, spoken(['Hello', 'there', 'friends.'])), VE_WHISPER_MODEL: writeFakeModel(dir) }
    const scores: Record<string, number> = {}
    const printed: Record<string, string> = {}

    for (const [made, first] of [['calm', 1.2], ['punchy', 1.22]] as const) {
      const clip = makeClip(dir, `${made}-talk.mp4`, talk(first), { videoSource: STILL_SOURCE })
      const raw = sha(clip)
      const edited = runCli(['edit', clip, '--style', made, '--out', join(dir, 'edits', made)], { cwd: dir, env })
      expect(edited.status, edited.stderr).toBe(0)
      const video = join(dir, 'edits', made, `${made}-talk.edited.mp4`)
      const before = sha(video)

      for (const against of ['calm', 'punchy']) {
        const compared = runCli(['compare', video, '--style', against], { cwd: dir, env })
        expect(compared.status, compared.stderr).toBe(0)
        scores[`${made} against ${against}`] = Number(/: (\d+) out of 100/.exec(compared.stdout)?.[1])
        printed[`${made} against ${against}`] = compared.stdout
      }
      expect(sha(video)).toBe(before)
      expect(sha(clip)).toBe(raw)
    }

    expect(scores['calm against calm']).toBeGreaterThanOrEqual(85)
    expect(scores['punchy against punchy']).toBeGreaterThanOrEqual(85)
    expect((scores['calm against calm'] ?? 0) - (scores['calm against punchy'] ?? 100)).toBeGreaterThanOrEqual(25)
    expect((scores['punchy against punchy'] ?? 0) - (scores['punchy against calm'] ?? 100)).toBeGreaterThanOrEqual(25)
    expect(printed['calm against punchy']).toMatch(/pauses much long/)
    expect(printed['punchy against calm']).toMatch(/pauses much short/)
    expect(printed['calm against punchy']).toMatch(/zoom much small/)
    expect(printed['punchy against calm']).toMatch(/zoom much big/)
  }, 180_000)
})
