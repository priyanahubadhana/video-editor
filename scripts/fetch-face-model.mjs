// Downloads the MediaPipe models the thumbnails use into models/ once, and checks each is the right file (Apache-2.0, about 250 KB each):
//   the face model (blaze_face_short_range.tflite, finds faces) and the cutout model (selfie_segmenter.tflite, cuts the person out).
// Works the same on Windows, macOS and Linux:   node scripts/fetch-face-model.mjs
// (--url, --sha256 and --to are for the tests: fetch only the model named by the URL's last part from there, with this sha256, into this folder;
//  --timeout is the seconds a download may take, 60 unless told.)
// Never overwrites: a model already there is checked and left alone. Exit 0 = the models are in place, 1 = one is not (the reason is printed).
import { createHash, randomBytes } from 'node:crypto'
import { constants, copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const MODELS = [
  {
    name: 'blaze_face_short_range.tflite',
    label: 'face model',
    url: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
    sha256: 'b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f',
  },
  {
    name: 'selfie_segmenter.tflite',
    label: 'cutout model',
    url: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite',
    sha256: '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b',
  },
]
/** No model is near this size (each is about 250 KB): a bigger answer is the wrong file. */
const MAX_MB = 10
const MAX_BYTES = MAX_MB * 1024 * 1024
const { values } = parseArgs({
  options: {
    url: { type: 'string' },
    sha256: { type: 'string' },
    to: { type: 'string', default: resolve(import.meta.dirname, '../models') },
    timeout: { type: 'string', default: '60' },
  },
})

/** The models to fetch: all of them, or with --url only the one the URL names (with --sha256 as its hash when given). */
function chosen() {
  if (values.url === undefined) return MODELS
  const name = basename(new URL(values.url).pathname)
  const model = MODELS.find((known) => known.name === name)
  if (model === undefined) {
    console.error(`${values.url} is not one of the models (${MODELS.map((known) => known.name).join(', ')}).`)
    process.exit(1)
  }
  return [{ ...model, url: values.url, sha256: values.sha256 ?? model.sha256 }]
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

/** Fetches one model into the folder; returns the sentence that says why it is not in place, or undefined when it is. */
async function fetchModel({ name, label, url, sha256: expected }) {
  const target = join(values.to, name)
  if (existsSync(target)) {
    if (sha256(readFileSync(target)) === expected) {
      console.log(`The ${label} is already there: ${target}`)
      return undefined
    }
    return `A file is already at ${target} but it is not the expected ${label}. Move it somewhere else and run this again.`
  }

  // a link to nowhere: never download "through" it (a later step could follow it)
  if (lstatSync(target, { throwIfNoEntry: false }) !== undefined) {
    return `Something is already at ${target} (a link to a file that is not there). Move it somewhere else and run this again.`
  }

  let bytes
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(Number(values.timeout) * 1000) })
    if (!response.ok) return `The ${label} could not be downloaded from ${url} (the server said ${response.status}). Run this again later.`
    // read piece by piece, giving up past the cap, so a wrong or endless answer never fills the memory or the disk
    const tooBig = `The file at ${url} is bigger than ${MAX_MB} MB, far bigger than the ${label}. Nothing was saved.`
    if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) {
      await response.body?.cancel()
      return tooBig
    }
    const pieces = []
    let size = 0
    for await (const piece of response.body ?? []) {
      size += piece.length
      if (size > MAX_BYTES) return tooBig
      pieces.push(piece)
    }
    bytes = Buffer.concat(pieces)
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') return `The ${label} could not be downloaded from ${url}: it took longer than ${values.timeout} s. Check the internet connection and run this again.`
    return `The ${label} could not be downloaded from ${url} (${error instanceof Error ? error.message : String(error)}). Check the internet connection and run this again.`
  }
  const got = sha256(bytes)
  if (got !== expected) return `The downloaded file is not the expected ${label} (sha256 ${got}, expected ${expected}). Nothing was saved.`

  // written whole under a private name first, then put in place without overwriting, so a half-written model never shows and two runs cannot clash
  mkdirSync(values.to, { recursive: true })
  const part = join(values.to, `.${name}.${process.pid}.${randomBytes(4).toString('hex')}.part`)
  writeFileSync(part, bytes, { flag: 'wx' })
  /** Puts the part in place without overwriting: false when another run got there first. */
  const putInPlace = () => {
    try {
      linkSync(part, target)
      return true
    } catch (error) {
      if (error?.code === 'EEXIST') return false
    }
    // a folder that cannot hold hard links (FAT, exFAT): copy, still refusing to overwrite
    try {
      copyFileSync(part, target, constants.COPYFILE_EXCL)
      return true
    } catch (error) {
      if (error?.code === 'EEXIST') return false
      throw error
    }
  }
  let saved
  try {
    saved = putInPlace()
  } finally {
    unlinkSync(part)
  }
  console.log(saved ? `Saved the ${label} to ${target}` : `The ${label} is already there: ${target}`)
  return undefined
}

let failed = false
for (const model of chosen()) {
  const problem = await fetchModel(model)
  if (problem !== undefined) {
    console.error(problem)
    failed = true
  }
}
process.exit(failed ? 1 : 0)
