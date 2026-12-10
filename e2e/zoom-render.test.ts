import { execFileSync, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { realFfmpeg } from '../src/adapters/ffmpeg.ts'
import { planZoom } from '../src/domain/zoom-plan.ts'
import { BOX_SIZE, boxPlaces, makeBoxClip, type BoxPlace } from '../src/testing/box-clip.ts'
import { frameHashes, renderZoomLossless } from '../src/testing/lossless-zoom.ts'
import { makeMarkerClip, trackMarkers } from '../src/testing/marker-clip.ts'
import { ssimAgainstLanczosCrop } from '../src/testing/zoom-ssim.ts'
import { decodeAudio } from '../src/testing/decode-audio.ts'
import { probeStreamSeconds } from '../src/testing/make-clip.ts'
import { useTempDirs } from '../src/testing/run-cli.ts'

/** Parts of the given lengths in seconds (the source times do not matter to the zoom). */
const partsOf = (...lengths: number[]) => lengths.map((length, i) => ({ start: i * 100, end: i * 100 + length }))
const STRENGTH = 1.3
/** The most a test that renders 7 s of 1080p may take (ms): the default 5 s is too tight on a busy machine. */
const SLOW_RENDER_TEST_MS = 30_000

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

  it('keeps the zoom on the very last frame of a video that ends inside a zoom', async () => {
    const dir = tempDir()
    const clip = makeBoxClip(dir, 'talk.cut.mp4', 2)
    const plan = planZoom(partsOf(1, 1), { strength: STRENGTH, focus: { x: 0.5, y: 0.4 } })

    await realFfmpeg.zoom(clip, plan, join(dir, 'talk.cut.zoom.mp4'))

    const widths = boxPlaces(join(dir, 'talk.cut.zoom.mp4')).map((box) => box.width)
    expect(widths).toHaveLength(50)
    expect(widths[49]).toBeGreaterThan(BOX_SIZE * 1.15)
  })

  it('centres the zoom on the focus and keeps the crop inside the picture at the top edge (focus y 0)', async () => {
    const dir = tempDir()
    const clip = makeBoxClip(dir, 'talk.cut.mp4', 2)
    const plan = planZoom(partsOf(1, 1), { strength: STRENGTH, focus: { x: 0.5, y: 0 } })

    await realFfmpeg.zoom(clip, plan, join(dir, 'talk.cut.zoom.mp4'))

    // the box starts at (40, 20); zoomed 1.3 times about the middle of the top edge it sits at (4, 26): 52 minus the 48 px the crop starts in from the left
    const places = boxPlaces(join(dir, 'talk.cut.zoom.mp4'))
    expect(places[24]).toMatchObject({ left: 40, top: 20 })
    expect(places[25]).toMatchObject({ left: 4, top: 26 })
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

  it('keeps the crop inside the picture when the focus is the bottom-right corner: the picture grows away from that corner', async () => {
    const dir = tempDir()
    const clip = makeBoxClip(dir, 'talk.cut.mp4', 2, { x: 280, y: 160 })
    const plan = planZoom(partsOf(1, 1), { strength: STRENGTH, focus: { x: 1, y: 1 } })

    await realFfmpeg.zoom(clip, plan, join(dir, 'talk.cut.zoom.mp4'))

    // the box starts at (280, 160); zoomed 1.3 times about the bottom-right corner it sits at (280 * 1.3 - 96, 160 * 1.3 - 54) = (268, 154)
    const places = boxPlaces(join(dir, 'talk.cut.zoom.mp4'))
    expect(places[24]).toMatchObject({ left: 280, top: 160 })
    expect(places[25]).toMatchObject({ left: 268, top: 154 })
  })

  it('keeps the focus point still on screen at a punch-in: the same place zoomed and unzoomed, within 1 px', async () => {
    const dir = tempDir()
    // the focus (0.25, 0.4) of a 320x180 picture is the pixel (80, 72); the box is centred on it
    const clip = makeBoxClip(dir, 'talk.cut.mp4', 2, { x: 70, y: 62 })
    const plan = planZoom(partsOf(1, 1), { strength: STRENGTH, focus: { x: 0.25, y: 0.4 } })

    await realFfmpeg.zoom(clip, plan, join(dir, 'talk.cut.zoom.mp4'))

    const places = boxPlaces(join(dir, 'talk.cut.zoom.mp4'))
    const centre = (place: BoxPlace | undefined): { x: number; y: number } => ({ x: (place?.left ?? NaN) + ((place?.width ?? NaN) - 1) / 2, y: (place?.top ?? NaN) + ((place?.width ?? NaN) - 1) / 2 })
    expect(places[25]?.width).toBeGreaterThan(BOX_SIZE * 1.15)
    expect(Math.abs(centre(places[25]).x - centre(places[24]).x)).toBeLessThanOrEqual(1)
    expect(Math.abs(centre(places[25]).y - centre(places[24]).y)).toBeLessThanOrEqual(1)
  })

  it('pushes a long part in slowly: a box away from the focus only ever moves outward, by about 3% of its distance, across the part', async () => {
    const dir = tempDir()
    // joins at 1 s (frame 25); the 8 s part after it pushes from 1.3 to 1.339 about the top-left corner; the box's left edge starts 100 px in, so it goes from 130 to about 134
    const clip = makeBoxClip(dir, 'talk.cut.mp4', 9, { x: 100, y: 20 })
    const plan = planZoom(partsOf(1, 8), { strength: STRENGTH, focus: { x: 0, y: 0 } })

    await realFfmpeg.zoom(clip, plan, join(dir, 'talk.cut.zoom.mp4'))

    const lefts = boxPlaces(join(dir, 'talk.cut.zoom.mp4')).slice(25).map((box) => box.left)
    expect(lefts).toEqual([...lefts].sort((a, b) => a - b))
    expect(lefts[0]).toBe(130)
    expect(lefts[lefts.length - 1]).toBeGreaterThanOrEqual(133)
    expect(lefts[lefts.length - 1]).toBeLessThanOrEqual(135)
  })

  it('keeps the focus point still on screen all through a push: a box on the focus stays within 1 px of where it was', async () => {
    const dir = tempDir()
    // the focus (0.25, 0.4) is the pixel (80, 72); the box is centred on it
    const clip = makeBoxClip(dir, 'talk.cut.mp4', 9, { x: 70, y: 62 })
    const plan = planZoom(partsOf(1, 8), { strength: STRENGTH, focus: { x: 0.25, y: 0.4 } })

    await realFfmpeg.zoom(clip, plan, join(dir, 'talk.cut.zoom.mp4'))

    const centre = (box: BoxPlace): { x: number; y: number } => ({ x: box.left + (box.width - 1) / 2, y: box.top + (box.width - 1) / 2 })
    const pushed = boxPlaces(join(dir, 'talk.cut.zoom.mp4')).slice(25).map(centre)
    expect(Math.max(...pushed.map((c) => Math.abs(c.x - 79.5)))).toBeLessThanOrEqual(1.5)
    expect(Math.max(...pushed.map((c) => Math.abs(c.y - 71.5)))).toBeLessThanOrEqual(1.5)
  })

  it('moves the zoom by at most 0.1% between neighbouring frames inside a push, measured on two squares in the 1280x720 picture', () => {
    const dir = tempDir()
    const size = { width: 1280, height: 720 }
    // a punch at the join (frame 25), then 6.2 s of push; the squares are 640 px apart at no zoom, so their distance is the zoom
    const clip = makeMarkerClip(dir, 'talk.cut.mp4', 7.2, size)
    const plan = planZoom(partsOf(1, 6.2), { strength: 1.12, focus: { x: 0.5, y: 0.4 } })

    const frames = trackMarkers(renderZoomLossless(dir, clip, 'zoomed.mkv', plan, 25), size).slice(25)

    const distances = frames.map((frame) => frame.right.x - frame.left.x)
    expect(distances).toHaveLength(155)
    const steps = distances.slice(1).map((distance, i) => Math.abs(distance / (distances[i] ?? NaN) - 1))
    expect(Math.max(...steps)).toBeLessThanOrEqual(0.001)
  }, SLOW_RENDER_TEST_MS)

  it('changes the picture on every frame of a push, on a 1920x1080 picture (no run of identical frames, then a jump)', () => {
    const dir = tempDir()
    const size = { width: 1920, height: 1080 }
    const clip = makeMarkerClip(dir, 'talk.cut.mp4', 7.2, size)
    const plan = planZoom(partsOf(1, 6.2), { strength: 1.12, focus: { x: 0.5, y: 0.4 } })

    const hashes = frameHashes(renderZoomLossless(dir, clip, 'zoomed.mkv', plan, 25)).slice(25)

    expect(hashes).toHaveLength(155)
    const repeats = hashes.slice(1).filter((hash, i) => hash === hashes[i])
    expect(repeats).toHaveLength(0)
  }, SLOW_RENDER_TEST_MS)

  it('keeps the colour layer on the brightness layer all through a push on a 1280x720 picture: its offset jumps at most 0.1 px between frames', () => {
    const dir = tempDir()
    const size = { width: 1280, height: 720 }
    const clip = makeMarkerClip(dir, 'talk.cut.mp4', 7.2, size)
    const plan = planZoom(partsOf(1, 6.2), { strength: 1.12, focus: { x: 0.5, y: 0.4 } })

    const frames = trackMarkers(renderZoomLossless(dir, clip, 'zoomed.mkv', plan, 25), size).slice(25)

    // where the red square's colour sits minus where its brightness sits: constant if the colour moves with the picture
    const offsets = frames.map((frame) => ({ x: frame.leftColour.x - frame.left.x, y: frame.leftColour.y - frame.left.y }))
    const jumps = offsets.slice(1).flatMap((offset, i) => [Math.abs(offset.x - (offsets[i]?.x ?? NaN)), Math.abs(offset.y - (offsets[i]?.y ?? NaN))])
    expect(offsets).toHaveLength(155)
    expect(Math.max(...jumps)).toBeLessThanOrEqual(0.1)
  }, SLOW_RENDER_TEST_MS)

  it('moves the zoom by at most 0.1% between neighbouring frames inside a push, measured on two squares in the 1920x1080 picture', () => {
    const dir = tempDir()
    const size = { width: 1920, height: 1080 }
    const clip = makeMarkerClip(dir, 'talk.cut.mp4', 7.2, size)
    const plan = planZoom(partsOf(1, 6.2), { strength: 1.12, focus: { x: 0.5, y: 0.4 } })

    const frames = trackMarkers(renderZoomLossless(dir, clip, 'zoomed.mkv', plan, 25), size).slice(25)

    const distances = frames.map((frame) => frame.right.x - frame.left.x)
    expect(distances).toHaveLength(155)
    const steps = distances.slice(1).map((distance, i) => Math.abs(distance / (distances[i] ?? NaN) - 1))
    expect(Math.max(...steps)).toBeLessThanOrEqual(0.001)
  }, SLOW_RENDER_TEST_MS)

  it('keeps the colour layer on the brightness layer all through a push on a 1920x1080 picture: its offset jumps at most 0.1 px between frames', () => {
    const dir = tempDir()
    const size = { width: 1920, height: 1080 }
    const clip = makeMarkerClip(dir, 'talk.cut.mp4', 7.2, size)
    const plan = planZoom(partsOf(1, 6.2), { strength: 1.12, focus: { x: 0.5, y: 0.4 } })

    const frames = trackMarkers(renderZoomLossless(dir, clip, 'zoomed.mkv', plan, 25), size).slice(25)

    const offsets = frames.map((frame) => ({ x: frame.leftColour.x - frame.left.x, y: frame.leftColour.y - frame.left.y }))
    const jumps = offsets.slice(1).flatMap((offset, i) => [Math.abs(offset.x - (offsets[i]?.x ?? NaN)), Math.abs(offset.y - (offsets[i]?.y ?? NaN))])
    expect(offsets).toHaveLength(155)
    expect(Math.max(...jumps)).toBeLessThanOrEqual(0.1)
  }, SLOW_RENDER_TEST_MS)

  it('matches a plain lanczos crop at SSIM 0.98 or better on a 1280x720 picture, on a punch-in frame and on a frame in the middle of a push', async () => {
    const dir = tempDir()
    const size = { width: 1280, height: 720 }
    const focus = { x: 0.5, y: 0.5 }
    // fine detail, so a soft or shifted zoom shows; 1.25 makes whole pixel sizes for the plain crop (1600x900)
    const clip = join(dir, 'talk.cut.mp4')
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-t', '8', '-i', 'testsrc2=size=1280x720:rate=25', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p', clip])
    // the push ends 3% closer than it begins and eases (smoothstep), so halfway through (frame 112 of 25..199) it is 1.5% closer: strength 1.25 / 1.015 makes that 1.25 exactly
    const pushStrength = 1.25 / 1.015

    await realFfmpeg.zoom(clip, planZoom(partsOf(1, 7), { strength: 1.25, focus }), join(dir, 'punch.mp4'))
    await realFfmpeg.zoom(clip, planZoom(partsOf(1, 7), { strength: pushStrength, focus }), join(dir, 'push.mp4'))

    expect(ssimAgainstLanczosCrop(join(dir, 'punch.mp4'), clip, 30, 1.25, size, focus)).toBeGreaterThanOrEqual(0.98)
    expect(ssimAgainstLanczosCrop(join(dir, 'push.mp4'), clip, 112, 1.25, size, focus)).toBeGreaterThanOrEqual(0.98)
  }, SLOW_RENDER_TEST_MS)

  it('matches a plain lanczos crop at SSIM 0.98 or better on a 1920x1080 picture, on a punch-in frame and on a frame in the middle of a push', async () => {
    const dir = tempDir()
    const size = { width: 1920, height: 1080 }
    const focus = { x: 0.5, y: 0.5 }
    // fine detail, so a soft or shifted zoom shows; 1.25 makes whole pixel sizes for the plain crop (2400x1350)
    const clip = join(dir, 'talk.cut.mp4')
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-t', '8', '-i', 'testsrc2=size=1920x1080:rate=25', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p', clip])
    // the push ends 3% closer than it begins and eases (smoothstep), so halfway through (frame 112 of 25..199) it is 1.5% closer: strength 1.25 / 1.015 makes that 1.25 exactly
    const pushStrength = 1.25 / 1.015

    await realFfmpeg.zoom(clip, planZoom(partsOf(1, 7), { strength: 1.25, focus }), join(dir, 'punch.mp4'))
    await realFfmpeg.zoom(clip, planZoom(partsOf(1, 7), { strength: pushStrength, focus }), join(dir, 'push.mp4'))

    expect(ssimAgainstLanczosCrop(join(dir, 'punch.mp4'), clip, 30, 1.25, size, focus)).toBeGreaterThanOrEqual(0.98)
    expect(ssimAgainstLanczosCrop(join(dir, 'push.mp4'), clip, 112, 1.25, size, focus)).toBeGreaterThanOrEqual(0.98)
  }, SLOW_RENDER_TEST_MS)

  it('leaves the frames before the first zoom as sharp as the cut video: SSIM of the first second against the source is at least 0.995', async () => {
    const dir = tempDir()
    const clip = join(dir, 'talk.cut.mp4')
    // fine detail (testsrc2) at 640x360, so a needless resize shows up as lost sharpness
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-t', '2', '-i', 'testsrc2=size=640x360:rate=25', '-f', 'lavfi', '-t', '2', '-i', 'sine=frequency=440:sample_rate=48000', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip])
    const plan = planZoom(partsOf(1, 1), { strength: STRENGTH, focus: { x: 0.5, y: 0.4 } })

    await realFfmpeg.zoom(clip, plan, join(dir, 'talk.cut.zoom.mp4'))

    const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-t', '1', '-i', join(dir, 'talk.cut.zoom.mp4'), '-t', '1', '-i', clip, '-lavfi', 'ssim', '-f', 'null', '-'], { encoding: 'utf8' })
    expect(Number(/All:([0-9.]+)/.exec(stderr)?.[1])).toBeGreaterThanOrEqual(0.995)
  })

  it('copies the sound untouched and keeps picture and sound the same length', async () => {
    const dir = tempDir()
    const clip = makeBoxClip(dir, 'talk.cut.mp4', 3)
    const plan = planZoom(partsOf(1.5, 1.5), { strength: STRENGTH, focus: { x: 0.5, y: 0.4 } })

    await realFfmpeg.zoom(clip, plan, join(dir, 'talk.cut.zoom.mp4'))

    const samples = (path: string): Buffer => Buffer.from(decodeAudio(path).buffer)
    expect(samples(join(dir, 'talk.cut.zoom.mp4')).equals(samples(clip))).toBe(true)
    expect(probeStreamSeconds(join(dir, 'talk.cut.zoom.mp4'), 'v')).toBeCloseTo(probeStreamSeconds(clip, 'v'), 6)
    expect(probeStreamSeconds(join(dir, 'talk.cut.zoom.mp4'), 'a')).toBeCloseTo(probeStreamSeconds(clip, 'a'), 6)
  })
})
