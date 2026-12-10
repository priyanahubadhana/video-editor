import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseStyle, STYLES } from '../src/domain/style.ts'
import { writeFakeModel, writeFakeTranscriber } from '../src/testing/fake-transcriber.ts'
import { makeClip, type ToneOrSilence } from '../src/testing/make-clip.ts'
import { runCli, useTempDirs } from '../src/testing/run-cli.ts'
import { spoken } from '../src/testing/words.ts'

const sha = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex')

/** A still, busy picture (the first frame of testsrc2, held): a punch-in on it is plain to see, and nothing else moves. */
const STILL_SOURCE = 'testsrc2=size=320x180:rate=25,trim=end_frame=1,loop=loop=-1:size=1,setpts=N/25/TB'

/**
 * Five stretches of "speech" with pauses long enough for every built-in style to cut, starting with `first` seconds of speech.
 * The editor snaps each cut to a whole frame (0.04 s), so the pause it keeps depends on where a pause starts within a frame: real speech lands
 * anywhere and the errors even out over many cuts, but five tones do not. So each style's reference starts where its kept pause snaps exactly:
 * pauses on whole frames for calm (padding 0.2 s, five frames), and half a frame later for punchy (padding 0.06 s, one and a half frames).
 */
const talk = (first: number): readonly ToneOrSilence[] => [
  { kind: 'tone', seconds: first }, { kind: 'silence', seconds: 1 }, { kind: 'tone', seconds: 1.6 }, { kind: 'silence', seconds: 1.2 },
  { kind: 'tone', seconds: 1.4 }, { kind: 'silence', seconds: 1 }, { kind: 'tone', seconds: 1.8 }, { kind: 'silence', seconds: 1.12 }, { kind: 'tone', seconds: 1.2 },
]

describe('learn (end to end, fake transcriber)', () => {
  const tempDir = useTempDirs('learn-e2e-')

  it('learns calm and punchy back from videos our own editor made in those styles, within 10%', () => {
    const dir = tempDir()
    const env = { ...process.env, VE_PYTHON: writeFakeTranscriber(dir, spoken(['Hello', 'there', 'friends.'])), VE_WHISPER_MODEL: writeFakeModel(dir) }

    for (const [id, first] of [['calm', 1.2], ['punchy', 1.22]] as const) {
      const clip = makeClip(dir, `${id}-talk.mp4`, talk(first), { videoSource: STILL_SOURCE })
      const raw = sha(clip)
      const edited = runCli(['edit', clip, '--style', id, '--out', join(dir, 'edits', id)], { cwd: dir, env })
      expect(edited.status, edited.stderr).toBe(0)
      const references = join(dir, 'styles', id)
      mkdirSync(references, { recursive: true })
      copyFileSync(join(dir, 'edits', id, `${id}-talk.edited.mp4`), join(references, 'talk.mp4'))
      const before = sha(join(references, 'talk.mp4'))

      const learned = runCli(['learn', references, '--name', `${id}-learned`, '--out', join(dir, 'learned')], { cwd: dir, env })

      expect(learned.status, learned.stderr).toBe(0)
      const presetPath = join(dir, 'learned', `${id}-learned.style.json`)
      const preset = JSON.parse(readFileSync(presetPath, 'utf8')) as { extends: string }
      const style = parseStyle(readFileSync(presetPath, 'utf8'), presetPath)
      const truth = STYLES.get(id)
      expect(preset.extends).toBe(id)
      expect(style.cut.padding / (truth?.cut.padding ?? NaN)).toBeGreaterThan(0.9)
      expect(style.cut.padding / (truth?.cut.padding ?? NaN)).toBeLessThan(1.1)
      expect(style.cut.minSilence / (truth?.cut.minSilence ?? NaN)).toBeGreaterThan(0.9)
      expect(style.cut.minSilence / (truth?.cut.minSilence ?? NaN)).toBeLessThan(1.1)
      // within 10% of the zoom itself (6% closer learned as 5.4% to 6.6%), not just of the strength number
      expect((style.zoom.strength - 1) / ((truth?.zoom.strength ?? NaN) - 1)).toBeGreaterThan(0.9)
      expect((style.zoom.strength - 1) / ((truth?.zoom.strength ?? NaN) - 1)).toBeLessThan(1.1)
      expect(sha(join(references, 'talk.mp4'))).toBe(before)
      expect(readdirSync(references)).toEqual(['talk.mp4'])
      expect(sha(clip)).toBe(raw)
    }
  }, 120_000)
  it('learns a small 3% punch-in with a 0.15 s kept pause back from our own edit, within 10%', () => {
    const dir = tempDir()
    const env = { ...process.env, VE_PYTHON: writeFakeTranscriber(dir, spoken(['Hello', 'there', 'friends.'])), VE_WHISPER_MODEL: writeFakeModel(dir) }
    const truth = { minSilence: 0.5, padding: 0.15, strength: 1.03 }
    const preset = join(dir, 'small.style.json')
    writeFileSync(preset, JSON.stringify({ id: 'small', version: 1, cut: { minSilence: truth.minSilence, padding: truth.padding }, zoom: { strength: truth.strength } }))
    const clip = makeClip(dir, 'small-talk.mp4', talk(1.2), { videoSource: STILL_SOURCE })
    const edited = runCli(['edit', clip, '--style', preset, '--out', join(dir, 'edits')], { cwd: dir, env })
    expect(edited.status, edited.stderr).toBe(0)
    const references = join(dir, 'styles', 'small')
    mkdirSync(references, { recursive: true })
    copyFileSync(join(dir, 'edits', 'small-talk.edited.mp4'), join(references, 'talk.mp4'))

    const learned = runCli(['learn', references, '--name', 'small-learned', '--out', join(dir, 'learned')], { cwd: dir, env })

    expect(learned.status, learned.stderr).toBe(0)
    const presetPath = join(dir, 'learned', 'small-learned.style.json')
    const style = parseStyle(readFileSync(presetPath, 'utf8'), presetPath)
    expect(style.cut.padding / truth.padding).toBeGreaterThan(0.9)
    expect(style.cut.padding / truth.padding).toBeLessThan(1.1)
    expect((style.zoom.strength - 1) / (truth.strength - 1)).toBeGreaterThan(0.9)
    expect((style.zoom.strength - 1) / (truth.strength - 1)).toBeLessThan(1.1)
  }, 120_000)
})

