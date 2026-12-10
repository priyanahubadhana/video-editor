import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { calmReference } from '../../testing/calm-reference.ts'
import { fakeOutputFolder, fakeTranscriber } from '../../testing/fakes.ts'
import { useTempDirs } from '../../testing/run-cli.ts'
import { spoken } from '../../testing/words.ts'
import { parseStepArgs } from '../step.ts'
import { compareStep } from './compare-step.ts'

describe('compareStep.run', () => {
  const tempDir = useTempDirs('compare-step-')

  it('measures the video, compares it with the style, and writes nothing without --out', async () => {
    const video = join(tempDir(), 'mine.mp4')
    writeFileSync(video, 'x')
    const output = fakeOutputFolder()

    const result = await compareStep.run(parseStepArgs(compareStep, [video, '--style', 'calm']), { ffmpeg: calmReference(), outputFolder: () => output, transcriber: fakeTranscriber(spoken(['word'])) })

    expect(result.comparison.rows.slice(0, 2).map((row) => [row.what, row.video, row.verdict])).toEqual([['pause kept at a cut', '0.4 s', 'close'], ['punch-in zoom', '6% closer', 'close']])
    expect(output.events.filter((event) => event.startsWith('claim') || event.startsWith('commit'))).toEqual([])
  })
})
