import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { realOutputFolder } from '../../adapters/output-folder.ts'
import { fakeFfmpeg, fakeTranscriber } from '../../testing/fakes.ts'
import { useTempDirs } from '../../testing/run-cli.ts'
import { spoken } from '../../testing/words.ts'
import { command, type StepEnv } from '../step.ts'
import { editStep } from './edit-step.ts'

/** An ffmpeg whose three video passes each write a small file saying which pass made it. */
const writingFfmpeg = () => fakeFfmpeg({
  detectSilence: () => [],
  render: async (_clip, _plan, output) => { writeFileSync(output, 'cut video') },
  zoom: async (_clip, _plan, output) => { writeFileSync(output, 'zoomed video') },
  burnSubtitles: async (_clip, _ass, _fonts, output) => { writeFileSync(output, 'captioned video') },
})

describe('edit', () => {
  const tempDir = useTempDirs('edit-step-')

  /** Runs `edit` on a pretend raw clip in a temp folder, collecting what it printed. */
  async function runEdit(extra: readonly string[] = [], env: Partial<StepEnv> = {}): Promise<{ dir: string; lines: string[]; final: string }> {
    const dir = tempDir()
    const lines: string[] = []
    const prepared = command(editStep).prepare([join(dir, 'talk.mov'), '--out', join(dir, 'out'), ...extra])
    const final = await prepared.run({
      ffmpeg: writingFfmpeg(), outputFolder: realOutputFolder, transcriber: fakeTranscriber(spoken(['hello', 'there'])),
      log: (line) => lines.push(line), ...env,
    })
    return { dir, lines, final }
  }

  it('runs cut, then zoom, then caption, telling each step as it starts and what it made, then names the finished file', async () => {
    const { dir, lines, final } = await runEdit()

    expect(lines.map((line) => line.slice(0, 12))).toEqual(['Step 1 of 3: ', 'Cut: 4.00 s -', 'Step 2 of 3: ', 'Zoomed in on ', 'Step 3 of 3: ', 'Captioned 2 '])
    expect(lines[0]).toBe('Step 1 of 3: cut')
    expect(final).toBe(`Finished: ${join(dir, 'out', 'talk.edited.mp4')}`)
    expect(readFileSync(join(dir, 'out', 'talk.edited.mp4'), 'utf8')).toBe('captioned video')
    expect(readdirSync(join(dir, 'out')).sort()).toEqual([
      'talk.cut.json', 'talk.cut.mp4', 'talk.cut.zoom.json', 'talk.cut.zoom.mp4',
      'talk.cut.zoom.captioned.mp4', 'talk.cut.zoom.captioned.srt', 'talk.cut.zoom.captioned.words.json', 'talk.edited.json', 'talk.edited.mp4',
    ].sort())
  })
})
