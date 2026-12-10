import { describe, expect, it } from 'vitest'
import { punchIn, type GreyFrame } from './punch-in.ts'

const WIDTH = 160
const HEIGHT = 90

/** A busy, fixed picture: brightness at (x, y) as shares of the width and height. */
const scene = (x: number, y: number): number => 128 + 60 * Math.sin(x * 23) * Math.cos(y * 17) + 50 * Math.sign(Math.sin(x * 9 + y * 5))
const other = (x: number, y: number): number => 128 + 90 * Math.cos(x * 31 + y * 3)

/** The picture seen `strength` times closer around the focus (shares of the picture), as our zoom makes it. */
function frame(picture: (x: number, y: number) => number, strength = 1, focus = { x: 0.5, y: 0.4 }): GreyFrame {
  const pixels = new Uint8Array(WIDTH * HEIGHT)
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const u = focus.x + ((x + 0.5) / WIDTH - focus.x) / strength
      const v = focus.y + ((y + 0.5) / HEIGHT - focus.y) / strength
      pixels[y * WIDTH + x] = Math.max(0, Math.min(255, Math.round(picture(u, v))))
    }
  }
  return { width: WIDTH, height: HEIGHT, pixels }
}

describe('punchIn', () => {
  it('finds how much closer the picture after a cut is', () => {
    expect(punchIn(frame(scene), frame(scene, 1.12))).toBeCloseTo(1.12, 2)
  })

  it('gives no punch-in for a cut to another picture, or for no change at all', () => {
    expect(punchIn(frame(scene), frame(other))).toBeUndefined()
    expect(punchIn(frame(scene), frame(scene))).toBeUndefined()
  })

  it('counts a punch-out the same as a punch-in, and not a drift under 1%', () => {
    expect(punchIn(frame(scene, 1.18), frame(scene))).toBeCloseTo(1.18, 2)
    expect(punchIn(frame(scene), frame(scene, 1.008))).toBeUndefined()
  })
})
