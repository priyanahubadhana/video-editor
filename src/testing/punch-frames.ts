import type { GreyFrame } from '../domain/punch-in.ts'

const WIDTH = 160
const HEIGHT = 90

/** A busy, fixed picture: brightness at (x, y) as shares of the width and height. */
const SCENE = (x: number, y: number): number => 128 + 60 * Math.sin(x * 23) * Math.cos(y * 17) + 50 * Math.sign(Math.sin(x * 9 + y * 5))
/** Another picture, nothing like the scene: what a hard cut goes to. */
const OTHER = (x: number, y: number): number => 128 + 90 * Math.cos(x * 31 + y * 3)

/** The picture seen `strength` times closer around the focus (shares of the picture), as the zoom step makes it. 160 x 90. */
function draw(picture: (x: number, y: number) => number, strength: number, focus: { readonly x: number; readonly y: number }): GreyFrame {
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

/** The fixed scene, `strength` times closer (1 = as shot), centred on the default focus. */
export const sceneFrame = (strength = 1, focus = { x: 0.5, y: 0.4 }): GreyFrame => draw(SCENE, strength, focus)

/** A picture nothing like the scene. */
export const otherFrame = (): GreyFrame => draw(OTHER, 1, { x: 0.5, y: 0.5 })

/** Upright bars of flat colour with hard edges (like a test card), `strength` times closer around the default focus. */
export const barsFrame = (strength = 1): GreyFrame => draw((x, y) => ([30, 220, 90, 160, 250, 10, 120][Math.min(6, Math.max(0, Math.floor(x * 7)))] ?? 0) + (y > 0.7 ? 5 : 0), strength, { x: 0.5, y: 0.4 })
