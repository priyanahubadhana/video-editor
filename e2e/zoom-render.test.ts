import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { realFfmpeg } from '../src/adapters/ffmpeg.ts'
import { planZoom } from '../src/domain/zoom-plan.ts'
import { BOX_SIZE, boxPlaces, makeBoxClip } from '../src/testing/box-clip.ts'
import { useTempDirs } from '../src/testing/run-cli.ts'

/** Parts of the given lengths in seconds (the source times do not matter to the zoom). */
const partsOf = (...lengths: number[]) => lengths.map((length, i) => ({ start: i * 100, end: i * 100 + length }))
const STRENGTH = 1.3

describe('zoom render with real ffmpeg', () => {
  const tempDir = useTempDirs('zoom-render-')

  it('changes the zoom on exactly the join frames and on no other frame', async () => {
    const dir = tempDir()
    // joins at 1.21 s, 2.21 s and 3.01 s = frames 30.25, 55.25, 75.25 -> 30, 55, 75; the 0.8 s part keeps the zoom, so frame 55 does not change
    const clip = makeBoxClip(dir, 'talk.cut.mp4', 4.4)
    const plan = planZoom(partsOf(1.21, 1.0, 0.8, 1.4), { strength: STRENGTH, focus: { x: 0.5, y: 0.4 } })

    await realFfmpeg.zoom(clip, plan, join(dir, 'talk.cut.zoom.mp4'))

    const zoomed = boxPlaces(join(dir, 'talk.cut.zoom.mp4')).map((box) => box.width > BOX_SIZE * 1.15)
    expect(zoomed.length).toBe(110)
    expect(zoomed).toEqual(Array.from({ length: 110 }, (_, frame) => frame >= 30 && frame < 75))
  })

  it('keeps the crop inside the picture when the focus is a corner: the picture grows away from that corner', async () => {
    const dir = tempDir()
    const clip = makeBoxClip(dir, 'talk.cut.mp4', 2)
    const plan = planZoom(partsOf(1, 1), { strength: STRENGTH, focus: { x: 0, y: 0 } })

    await realFfmpeg.zoom(clip, plan, join(dir, 'talk.cut.zoom.mp4'))

    // the box starts at (40, 20); zoomed 1.3 times about the top-left corner it sits at (52, 26)
    const places = boxPlaces(join(dir, 'talk.cut.zoom.mp4'))
    expect(places[24]).toMatchObject({ left: 40, top: 20 })
    expect(places[25]).toMatchObject({ left: 52, top: 26 })
  })
})
