import { describe, expect, it } from 'vitest'
import { explainFailure } from './cut-error.ts'

describe('explainFailure', () => {
  it('says plainly that a folder is not writable when the system answers EACCES', () => {
    const denied = Object.assign(new Error("EACCES: permission denied, mkdir '/locked/out'"), { code: 'EACCES', path: '/locked/out' })

    expect(explainFailure(denied)).toEqual({
      message: 'Permission denied: /locked/out. Pick another --out folder or fix its permissions.',
      exitCode: 1,
    })
  })
})
