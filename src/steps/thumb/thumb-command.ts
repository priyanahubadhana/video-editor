// The thumbnail step: from a video, three 1280x720 thumbnails in the brand look and a check picture (.scratch/thumbnails/spec.md).
// The deciding is pure (frame-picker, thumb-title, thumb-layout, thumbs-check); this file only runs the adapters in order.
import { writeFileSync } from 'node:fs'
import { basename, extname, resolve } from 'node:path'
import type { CutoutFrame } from '../../adapters/cutout.ts'
import type { WorkFolder } from '../../adapters/output-folder.ts'
import { rasteriseOpaque } from '../../adapters/rasterise.ts'
import type { Box } from '../../domain/frame-picker.ts'
import { pickFrames } from '../../domain/frame-picker.ts'
import { layoutThumbnail, type ThumbVariant } from '../../domain/thumb-layout.ts'
import { chooseTitle, splitTitle } from '../../domain/thumb-title.ts'
import { thumbsCheck } from '../../domain/thumbs-check.ts'
import { UserError } from '../../domain/user-error.ts'
import type { Word } from '../../domain/words.ts'
import type { Stage, StepEnv } from '../step.ts'

/** Where to put the thumbnails, and the title words (the transcript's main words when absent). */
export interface ThumbOptions {
  readonly outDir: string
  readonly title?: string
}

/** What a finished thumb run made: the three thumbnails in variant order, the check picture and the title used. */
export interface ThumbResult {
  /** The video the thumbnails were made from (edit goes on with it). */
  readonly videoPath: string
  readonly thumbnails: readonly string[]
  readonly checkPath: string
  readonly title: string
  /** The moment (seconds) each variant shows, in variant order; with fewer than three picks some are the same. */
  readonly moments: readonly number[]
}

/** What `<name>.thumb.json` records: where they came from, the title, and for each variant the moment and face it shows. */
export interface ThumbFile {
  readonly source: string
  readonly title: string
  readonly thumbnails: readonly { readonly variant: ThumbVariant; readonly seconds: number; readonly face: Box | null }[]
}

const VARIANTS: readonly ThumbVariant[] = [1, 2, 3]
/** YouTube refuses a thumbnail of 2 MB or more, and means 2,000,000 bytes. */
const MAX_BYTES = 2_000_000
/** With no face found, the framed photo is taken at these shares of the video's length. */
const NO_FACE_MOMENTS: readonly number[] = [0.25, 0.5, 0.75]
const ARTIFACTS = ['1.png', '2.png', '3.png', 'check.png'] as const

const asImage = (png: Buffer): { href: string; width: number; height: number } => ({ href: `data:image/png;base64,${png.toString('base64')}`, width: 1280, height: 720 })

/** What is said in `video`, for a title when the owner gave none. */
async function listen(video: string, work: WorkFolder, { ffmpeg, transcriber, signal }: StepEnv): Promise<Word[]> {
  if (!ffmpeg.hasAudio(video)) throw new UserError(`${video} has no audio track, so there are no words to make a title from. Give one with --title "..." (up to 4 words).`, 1)
  const wav = work.path('audio.wav')
  await ffmpeg.extractAudio(video, wav, signal)
  return transcriber.transcribe(wav, signal)
}

/** The video's length in seconds, or a plain sentence when the probe could not tell it. */
function lengthOf(video: string, { ffmpeg }: StepEnv): number {
  const { seconds } = ffmpeg.probe(video)
  if (!Number.isFinite(seconds) || seconds <= 0) throw new UserError(`Could not tell how long ${video} is, so no moment could be taken for the thumbnails. Check that the video plays, or re-save it and try again.`, 1)
  return seconds
}

/** Resolves when the thumbnails could be made on this machine (the face finder and the cutout maker load); rejects with a SetupError saying what is missing. */
export async function checkThumb({ faceFinder, cutoutMaker, signal }: StepEnv): Promise<void> {
  if (faceFinder === undefined || cutoutMaker === undefined) throw new Error('The thumb step needs the face finder and the cutout maker in its StepEnv')
  await faceFinder.check(signal)
  await cutoutMaker.check(signal)
}

/** Finds the face moments, cuts the person out at each, lays out the three variants and writes them with the check picture as `<name>.thumb.*` in the output folder. */
export async function runThumb(video: string, { outDir, title: given }: ThumbOptions, env: StepEnv): Promise<ThumbResult> {
  const { faceFinder, cutoutMaker, signal } = env
  if (faceFinder === undefined || cutoutMaker === undefined) throw new Error('The thumb step needs the face finder and the cutout maker in its StepEnv')
  const output = env.outputFolder(outDir)
  output.assertWritable()
  return output.withWorkFolder(async (work) => {
    const title = chooseTitle(given, given === undefined ? await listen(video, work, env) : [])
    const parts = splitTitle(title)
    const picks = pickFrames(await faceFinder.findFaces(video, signal))
    if (picks.kind === 'none') env.log?.(`${picks.reason} The thumbnails show the picture in a painted frame instead.`)
    // a picked result holds at least one pick
    const moments: readonly CutoutFrame[] = picks.kind === 'picked'
      ? picks.picks.map((pick) => ({ video, seconds: pick.seconds, face: pick.face }))
      : NO_FACE_MOMENTS.map((share) => ({ video, seconds: share * lengthOf(video, env), face: undefined }))
    const made = await output.produce({ base: basename(video, extname(video)), step: 'thumb', artifacts: ARTIFACTS }, async (partials) => {
      const pngs: Buffer[] = []
      const shown: ThumbFile['thumbnails'][number][] = []
      for (const [i, variant] of VARIANTS.entries()) {
        // fewer than three picks: the variants share the best moments (their washes and layouts still differ)
        const moment = moments[i % moments.length] as CutoutFrame
        const cutout = await cutoutMaker.cutOut(moment, work, signal)
        signal?.throwIfAborted()
        // over the limit the thumbnail comes in 256 colours instead of failing the run
        const png = rasteriseOpaque(layoutThumbnail(parts, cutout, variant).svg, MAX_BYTES)
        writeFileSync(partials.partialPath(ARTIFACTS[i] ?? '1.png'), png, { flag: 'wx' })
        pngs.push(png)
        shown.push({ variant, seconds: moment.seconds, face: moment.face ?? null })
      }
      writeFileSync(partials.partialPath('check.png'), rasteriseOpaque(thumbsCheck(pngs.map(asImage)).svg), { flag: 'wx' })
      return { source: resolve(video), title, thumbnails: shown } satisfies ThumbFile
    })
    return { videoPath: video, thumbnails: [made.files['1.png'], made.files['2.png'], made.files['3.png']], checkPath: made.files['check.png'], title, moments: made.data.thumbnails.map((shown) => shown.seconds) }
  })
}

/** "1 and 3", "1, 2 and 3". */
const listed = (numbers: readonly number[]): string => numbers.length < 2 ? numbers.join('') : `${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`

/** The sentence (after a full stop) naming the variants that show the same moment (fewer than three clear-face moments), or '' when all differ. */
function sharedFrames(moments: readonly number[]): string {
  const variantsAt = new Map<number, number[]>()
  for (const [i, seconds] of moments.entries()) variantsAt.set(seconds, [...(variantsAt.get(seconds) ?? []), i + 1])
  const shared = [...variantsAt].filter(([, variants]) => variants.length > 1).map(([seconds, variants]) => `Variants ${listed(variants)} share a frame (${seconds} s)`)
  if (shared.length === 0) return ''
  const count = variantsAt.size
  return `. ${shared.join('; ')}: the video has only ${count} ${count === 1 ? 'moment' : 'moments'} with a clear face at least 3 s apart.`
}

/** The thumb's one line: the title, where the files are, and which variants share a frame. */
export const formatThumb = ({ thumbnails, checkPath, title, moments }: ThumbResult): string =>
  `Thumbnails for "${title}": ${thumbnails.join(', ')} (check picture: ${checkPath})${sharedFrames(moments)}`

/** The thumbnails as a stage of `edit`. */
export const thumbStage: Stage<ThumbOptions, ThumbResult> = { name: 'thumbnails', run: runThumb, format: formatThumb, report: formatThumb }
