import { describe, expect, it } from 'vitest'
import { pickFrames, type Face, type SampledFrame } from './frame-picker.ts'

/** A level face of `size` px square with its top-left at (x, y), eyes a third of the way down. */
const face = (x: number, y: number, size: number, sharpness = 100): Face => ({
  box: { x, y, width: size, height: size },
  leftEye: { x: x + size * 0.3, y: y + size / 3 },
  rightEye: { x: x + size * 0.7, y: y + size / 3 },
  sharpness,
})

/** A 1000x500 frame at `seconds` with these faces. */
const frame = (seconds: number, ...faces: Face[]): SampledFrame => ({ seconds, width: 1000, height: 500, faces })

describe('pickFrames', () => {
  it('picks a frame with one clear face and gives where the face is in shares of the picture', () => {
    const result = pickFrames([frame(0), frame(0.5, face(400, 100, 200))])

    expect(result).toEqual({ kind: 'picked', picks: [{ seconds: 0.5, score: expect.any(Number), face: { x: 0.4, y: 0.2, width: 0.2, height: 0.4 } }] })
  })

  it('picks nothing from a video with no face, and says so plainly', () => {
    expect(pickFrames([frame(0), frame(0.5), frame(1)])).toEqual({ kind: 'none', reason: 'No face was found in the video, so no frame could be picked for the thumbnail.' })
  })
})
