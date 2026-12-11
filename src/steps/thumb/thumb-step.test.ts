import { describe, expect, it } from 'vitest'
import { UserError } from '../../domain/user-error.ts'
import { parseArgs } from '../../parse-args.ts'
import { STEPS } from '../index.ts'

const refusal = (argv: string[]): UserError => {
  try { parseArgs(STEPS, argv) } catch (error) { if (error instanceof UserError) return error; throw error }
  throw new Error(`parseArgs accepted ${argv.join(' ')}`)
}

describe('the thumb command', () => {
  it('reads the video, --title and --out, and refuses a title that cannot be a thumbnail before anything runs (exit 1)', () => {
    expect(parseArgs(STEPS, ['thumb', 'talk.mp4', '--title', 'Claude edits', '--out', 'edits']).outDir).toBe('edits')
    expect(refusal(['thumb', 'talk.mp4', '--title', 'one two three four five'])).toMatchObject({ exitCode: 1, message: expect.stringMatching(/5 words/) })
    expect(refusal(['thumb', 'talk.mp4', '--title', 'WWWWWWWWWWWWWW'])).toMatchObject({ exitCode: 1, message: expect.stringMatching(/does not fit/) })
    expect(refusal(['thumb'])).toMatchObject({ exitCode: 1, message: expect.stringMatching(/thumb <video>/) })
  })
})
