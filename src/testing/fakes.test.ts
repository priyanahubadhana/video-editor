import { describe, expect, it } from 'vitest'
import { subtitlesFilter } from '../render/captions-ass.ts'
import { subtitlesIn } from './fakes.ts'

describe('subtitlesIn (the fake ffmpeg reading back a captions pass)', () => {
  it('gives back the very paths subtitlesFilter escaped, also with quotes, colons, commas and brackets in them', () => {
    const ass = "/tmp/it's: a [odd], dir;/captions.ass"
    const fontsDir = '/repo/assets/fonts'

    expect(subtitlesIn(['crop=10:10:0:0', subtitlesFilter(ass, fontsDir)])).toEqual({ ass, fontsDir })
    expect(subtitlesIn(['setsar=1'])).toBeUndefined()
  })
})
