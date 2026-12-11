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

  it('drops frames with two or more faces, and says so plainly when every face frame had more than one', () => {
    const two = frame(0.5, face(100, 100, 200), face(600, 100, 200))
    const three = frame(1, face(50, 100, 100), face(400, 100, 100), face(800, 100, 100))

    expect(pickFrames([frame(0), two, three])).toEqual({
      kind: 'none', reason: 'Every frame with a face showed more than one face, so no frame could be picked for the thumbnail.',
    })
  })

  it('ranks a bigger face first', () => {
    const result = pickFrames([frame(0.5, face(450, 200, 100)), frame(5, face(400, 100, 200))])

    expect(result.kind === 'picked' && result.picks.map((pick) => pick.seconds)).toEqual([5, 0.5])
  })

  it('ranks a sharper face first, against the sharpest face of the same video', () => {
    const result = pickFrames([frame(0.5, face(400, 100, 200, 20)), frame(5, face(400, 100, 200, 80))])

    expect(result.kind === 'picked' && result.picks.map((pick) => [pick.seconds, pick.score])).toEqual([[5, expect.closeTo(0.08, 9)], [0.5, expect.closeTo(0.02, 9)]])
  })

  it('ranks a face in the middle of the picture above the same face at the edge', () => {
    const result = pickFrames([frame(0.5, face(0, 100, 200)), frame(5, face(400, 100, 200))])

    expect(result.kind === 'picked' && result.picks.map((pick) => pick.seconds)).toEqual([5, 0.5])
  })

  it('ranks a face with level eyes above the same face with the head tilted', () => {
    const level = face(400, 100, 200)
    const tilted: Face = { ...level, leftEye: { x: 460, y: 120 }, rightEye: { x: 540, y: 200 } }

    const result = pickFrames([frame(0.5, tilted), frame(5, level)])

    expect(result.kind === 'picked' && result.picks.map((pick) => pick.seconds)).toEqual([5, 0.5])
  })

  it('keeps the best 3 at least 3 s apart, best first', () => {
    const centred = (seconds: number, size: number): SampledFrame => frame(seconds, face(500 - size / 2, 100, size))
    const frames = [centred(1, 300), centred(1.5, 290), centred(2, 280), centred(4, 250), centred(4.5, 260), centred(8, 200), centred(9, 210), centred(12, 100)]

    const result = pickFrames(frames)

    expect(result.kind === 'picked' && result.picks.map((pick) => pick.seconds)).toEqual([1, 4.5, 9])
  })

  it('picks fewer than 3 from a video too short to hold 3 moments 3 s apart', () => {
    const frames = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4].map((seconds) => frame(seconds, face(400, 100, 200)))

    const result = pickFrames(frames)

    expect(result.kind === 'picked' && result.picks.map((pick) => pick.seconds)).toEqual([0, 3])
  })
})
