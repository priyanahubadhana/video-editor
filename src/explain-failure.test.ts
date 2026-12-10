import { describe, expect, it } from 'vitest'
import { explainFailure } from './explain-failure.ts'

describe('explainFailure', () => {
  it('says plainly that a folder is not writable when the system answers EACCES', () => {
    const denied = Object.assign(new Error("EACCES: permission denied, mkdir '/locked/out'"), { code: 'EACCES', path: '/locked/out' })

    expect(explainFailure(denied)).toEqual({
      message: 'Permission denied: /locked/out. Pick another --out folder or fix its permissions.',
      exitCode: 1,
    })
  })

  it('prints any other error as one plain line with exit 2', () => {
    expect(explainFailure(new Error('disk exploded'))).toEqual({ message: 'Something went wrong: disk exploded', exitCode: 2 })
    expect(explainFailure('a string was thrown')).toEqual({ message: 'Something went wrong: a string was thrown', exitCode: 2 })
  })
})
