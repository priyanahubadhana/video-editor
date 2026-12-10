import { describe, expect, it } from 'vitest'
import { UserError } from './domain/user-error.ts'
import { parseArgs } from './parse-args.ts'
import { STEPS } from './steps/index.ts'

const rejected = (argv: string[]): UserError => {
  try { parseArgs(STEPS, argv) } catch (error) { if (error instanceof UserError) return error; throw error }
  throw new Error(`parseArgs accepted ${argv.join(' ')}`)
}

describe('parseArgs', () => {
  it.each([
    ['an unknown command', ['captions', 'a.mp4'], 'Commands:'],
    ['no command', [], 'Usage'],
  ])('refuses %s with exit 1', (_what, argv, message) => {
    const error = rejected(argv)

    expect(error.exitCode).toBe(1)
    expect(error.message).toContain(message)
  })
})
