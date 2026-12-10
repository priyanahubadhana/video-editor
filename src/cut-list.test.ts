import { describe, expect, it } from 'vitest'
import { parseCutList } from './cut-list.ts'

const valid = { source: 'a.mp4', style: 'normal', noiseDb: -35, sourceSeconds: 4, outputSeconds: 2, parts: [{ start: 0, end: 2 }] }

describe('parseCutList', () => {
  it('reads a saved cut list', () => {
    expect(parseCutList(JSON.stringify(valid))).toEqual(valid)
  })

  it('rejects a cut list with a bad speech part', () => {
    expect(() => parseCutList(JSON.stringify({ ...valid, parts: [{ start: 0 }] }))).toThrow(/speech part/)
  })
})
