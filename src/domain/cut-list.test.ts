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

  it('reads the full settings of a new cut list, and still reads an old one without them', () => {
    const full = { ...valid, minSilence: 0.5, padding: 0.12, joinFadeSeconds: 0.01 }

    expect(parseCutList(JSON.stringify(full))).toEqual(full)
    expect(parseCutList(JSON.stringify(valid))).toEqual(valid)
  })

  it('reads a cut list made with a style this version does not know', () => {
    expect(parseCutList(JSON.stringify({ ...valid, style: 'dan-martell' })).style).toBe('dan-martell')
  })
})
