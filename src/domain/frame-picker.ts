// Picks the frames a thumbnail is made from: pure, from the faces seen in frames sampled from the video (src/adapters/face-finder.ts finds them).

/** A point in pixels of the sampled frame. */
export interface Point { readonly x: number; readonly y: number }

/** A rectangle: left, top, width and height. In a Face it is in pixels of the sampled frame; in a FramePick, in shares (0 to 1) of the picture. */
export interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** One face the detector saw in a sampled frame. */
export interface Face {
  readonly box: Box
  readonly leftEye: Point
  readonly rightEye: Point
  /** How sharp the face is (variance of the Laplacian of the face's grey pixels): only compared with other faces of the same video. */
  readonly sharpness: number
}

/** One frame sampled from the video: its time in seconds, its size in pixels and the faces in it. */
export interface SampledFrame {
  readonly seconds: number
  readonly width: number
  readonly height: number
  readonly faces: readonly Face[]
}

/** A frame chosen for a thumbnail: its time in seconds, its score (higher is better) and where the face is, in shares of the picture. */
export interface FramePick { readonly seconds: number; readonly score: number; readonly face: Box }

/** The best frames, best first; or none, with a plain sentence saying why. */
export type FramePicks =
  | { readonly kind: 'picked'; readonly picks: readonly FramePick[] }
  | { readonly kind: 'none'; readonly reason: string }

/** The best frames for a thumbnail, best first. */
export function pickFrames(frames: readonly SampledFrame[]): FramePicks {
  const clear = frames.flatMap((frame) => {
    const [only, ...others] = frame.faces
    return only === undefined || others.length > 0 ? [] : [{ frame, face: only }]
  })
  if (clear.length === 0) return { kind: 'none', reason: frames.some((frame) => frame.faces.length > 1) ? CROWDED : NO_FACE }
  const sharpest = Math.max(...clear.map(({ face }) => face.sharpness))
  const picks = clear.map(({ frame, face }): FramePick => {
    const box = inShares(face.box, frame)
    const sharpness = sharpest > 0 ? face.sharpness / sharpest : 1
    // 1 with the face's middle in the middle of the picture, 0.5 with it on the left or right edge
    const centred = 1 - Math.abs(box.x + box.width / 2 - 0.5)
    return { seconds: frame.seconds, score: box.width * box.height * sharpness * centred * eyesLevel(face), face: box }
  })
  const best: FramePick[] = []
  for (const pick of picks.sort((a, b) => b.score - a.score || a.seconds - b.seconds)) {
    if (best.length === PICKS) break
    if (best.every((kept) => Math.abs(kept.seconds - pick.seconds) >= MIN_GAP_SECONDS)) best.push(pick)
  }
  return { kind: 'picked', picks: best }
}

/** How many frames a thumbnail set needs (one per variant). */
const PICKS = 3
/** The least time between two picks, so the variants show different moments. */
const MIN_GAP_SECONDS = 3

const CROWDED = 'Every frame with a face showed more than one face, so no frame could be picked for the thumbnail.'
const NO_FACE = 'No face was found in the video, so no frame could be picked for the thumbnail.'

/** 1 for eyes on one level, falling as the head tilts (the cosine of the eye line's angle, so 0.5 at 60 degrees). */
function eyesLevel({ leftEye, rightEye }: Face): number {
  const across = Math.abs(rightEye.x - leftEye.x)
  const down = Math.abs(rightEye.y - leftEye.y)
  const length = Math.hypot(across, down)
  return length === 0 ? 1 : across / length
}

/** A box in pixels of the frame as shares of its width and height. */
function inShares(box: Box, frame: SampledFrame): Box {
  return { x: box.x / frame.width, y: box.y / frame.height, width: box.width / frame.width, height: box.height / frame.height }
}
