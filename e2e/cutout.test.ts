import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createCutoutMaker } from '../src/adapters/cutout.ts'
import { createFaceFinder } from '../src/adapters/face-finder.ts'
import { inTempWorkFolder } from '../src/adapters/output-folder.ts'
import { deltaE, type HexColour } from '../src/domain/colour.ts'
import { pickFrames } from '../src/domain/frame-picker.ts'
import { makeFaceClip, realFaceEnv } from '../src/testing/face-clip.ts'
import { decodePngRgba } from '../src/testing/png-pixels.ts'
import { useTempDirs } from '../src/testing/run-cli.ts'

const CREAM: HexColour = '#F7F0E1'

// Real MediaPipe (selfie_segmenter in models/) on a clip built from the public-domain portrait.
describe('cutting the person out with real MediaPipe', () => {
  const tempDir = useTempDirs('cutout-e2e-')

  it('cuts the picked person out tight, see-through around them, with a feathered thin cream outline', async () => {
    const dir = tempDir()
    const video = makeFaceClip(dir, 'talk.mp4', ['sharp'], 2)
    const picks = pickFrames(await createFaceFinder(realFaceEnv()).findFaces(video))
    const pick = picks.kind === 'picked' ? picks.picks[0] : undefined
    if (pick === undefined) throw new Error('the face finder found no face in the portrait clip')

    await inTempWorkFolder(async (work) => {
      const cutout = await createCutoutMaker(realFaceEnv()).cutOut({ video, seconds: pick.seconds, face: pick.face }, work)
      const pixels = decodePngRgba(readFileSync(cutout.path))

      // see-through beside the head, tight: something solid touches every edge but the top, which the outline only nears
      expect(pixels.alpha(0, 0)).toBe(0)
      expect(cutout.width).toBeLessThan(700)
      const column = (x: number): number[] => Array.from({ length: cutout.height }, (_, y) => pixels.alpha(x, y))
      const row = (y: number): number[] => Array.from({ length: cutout.width }, (_, x) => pixels.alpha(x, y))
      for (const edge of [row(0), row(cutout.height - 1), column(0), column(cutout.width - 1)]) expect(Math.max(...edge)).toBeGreaterThan(0)
      // across the head, from the left: feathered edge, then solid cream, then the face
      const eyes = Math.round(cutout.height * 0.3)
      const solid = Array.from({ length: cutout.width }, (_, x) => x).filter((x) => pixels.alpha(x, eyes) === 255)
      const first = solid[0] ?? 0
      expect(row(eyes).slice(0, first).some((alpha) => alpha > 0 && alpha < 255)).toBe(true)
      expect(deltaE(pixels.at(first + 1, eyes), CREAM)).toBeLessThan(5)
      expect(deltaE(pixels.at(Math.round(cutout.width / 2), eyes), CREAM)).toBeGreaterThan(20)
    })
  }, 60_000)

  it('a frame where the segmenter sees no person falls back to the framed photo (not exit 2)', async () => {
    const dir = tempDir()
    const video = makeFaceClip(dir, 'empty-room.mp4', ['none'], 2)

    await inTempWorkFolder(async (work) => {
      const cutout = await createCutoutMaker(realFaceEnv()).cutOut({ video, seconds: 1, face: { x: 0.45, y: 0.3, width: 0.1, height: 0.18 } }, work)
      const pixels = decodePngRgba(readFileSync(cutout.path))

      expect(cutout.height).toBeGreaterThan(cutout.width)
      expect(pixels.alpha(0, 0)).toBe(0)
      expect(deltaE(pixels.at(Math.round(cutout.width / 2), Math.round(cutout.height / 2)), '#606070')).toBeLessThan(6)
    })
  }, 60_000)

  it('check passes on this machine: Python, MediaPipe and the selfie segmenter in models/ all load', async () => {
    await expect(createCutoutMaker(realFaceEnv()).check()).resolves.toBeUndefined()
  }, 60_000)
})
