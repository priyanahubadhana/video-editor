import { describe, expect, it } from 'vitest'
import { createFaceFinder } from '../src/adapters/face-finder.ts'
import { pickFrames } from '../src/domain/frame-picker.ts'
import { makeFaceClip, realFaceEnv } from '../src/testing/face-clip.ts'
import { useTempDirs } from '../src/testing/run-cli.ts'

// Real MediaPipe (blaze_face_short_range in models/) on clips built from a public-domain portrait.
describe('picking thumbnail frames with real MediaPipe', () => {
  const tempDir = useTempDirs('pick-frames-')

  it('finds the one face, drops the frames with two, and ranks sharp before small before blurred, 3 s apart', async () => {
    const dir = tempDir()
    // 3 s each: none 0-3, sharp 3-6, blurred 6-9, two faces 9-12, small on the left 12-15
    const video = makeFaceClip(dir, 'talk.mp4', ['none', 'sharp', 'blurred', 'two', 'small-left'], 3)

    const frames = await createFaceFinder(realFaceEnv()).findFaces(video)

    expect(frames.map((frame) => frame.faces.length)).toEqual([0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1])
    const result = pickFrames(frames)
    const stretch = (seconds: number): string => ['none', 'sharp', 'blurred', 'two', 'small-left'][Math.floor(seconds / 3)] ?? 'after the end'
    expect(result.kind === 'picked' && result.picks.map((pick) => stretch(pick.seconds))).toEqual(['sharp', 'small-left', 'blurred'])
    const best = result.kind === 'picked' ? result.picks[0] : undefined
    expect(best?.face.x).toBeCloseTo(0.44, 1)
    expect(best?.face.width).toBeCloseTo(0.15, 1)
  }, 60_000)

  it('picks nothing from a video with no face and says why', async () => {
    const dir = tempDir()
    const video = makeFaceClip(dir, 'empty-room.mp4', ['none'], 2)

    const result = pickFrames(await createFaceFinder(realFaceEnv()).findFaces(video))

    expect(result).toEqual({ kind: 'none', reason: 'No face was found in the video, so no frame could be picked for the thumbnail.' })
  }, 60_000)

  it('check passes on this machine: Python, MediaPipe and the model in models/ all load', async () => {
    await expect(createFaceFinder(realFaceEnv()).check()).resolves.toBeUndefined()
  }, 60_000)
})
