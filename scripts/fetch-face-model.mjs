// Downloads the MediaPipe face model (blaze_face_short_range.tflite, Apache-2.0, about 230 KB) into models/ once, and checks it is the right file.
// Works the same on Windows, macOS and Linux:   node scripts/fetch-face-model.mjs
// (--url, --sha256 and --to are for the tests: where to download from, the file's expected sha256, and the folder to save into.)
// Never overwrites: a model already there is checked and left alone. Exit 0 = the model is in place, 1 = it is not (the reason is printed).
import { createHash, randomBytes } from 'node:crypto'
import { constants, copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const NAME = 'blaze_face_short_range.tflite'
const { values } = parseArgs({
  options: {
    url: { type: 'string', default: `https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/${NAME}` },
    sha256: { type: 'string', default: 'b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f' },
    to: { type: 'string', default: resolve(import.meta.dirname, '../models') },
  },
})
const target = join(values.to, NAME)
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const stop = (sentence) => { console.error(sentence); process.exit(1) }

if (existsSync(target)) {
  if (sha256(readFileSync(target)) === values.sha256) {
    console.log(`The face model is already there: ${target}`)
    process.exit(0)
  }
  stop(`A file is already at ${target} but it is not the expected face model. Move it somewhere else and run this again.`)
}

// a link to nowhere: never download "through" it (a later step could follow it)
if (lstatSync(target, { throwIfNoEntry: false }) !== undefined) {
  stop(`Something is already at ${target} (a link to a file that is not there). Move it somewhere else and run this again.`)
}

let bytes
try {
  const response = await fetch(values.url)
  if (!response.ok) stop(`The face model could not be downloaded from ${values.url} (the server said ${response.status}). Run this again later.`)
  bytes = Buffer.from(await response.arrayBuffer())
} catch (error) {
  stop(`The face model could not be downloaded from ${values.url} (${error instanceof Error ? error.message : String(error)}). Check the internet connection and run this again.`)
}
const got = sha256(bytes)
if (got !== values.sha256) stop(`The downloaded file is not the expected face model (sha256 ${got}, expected ${values.sha256}). Nothing was saved.`)

// written whole under a private name first, then put in place without overwriting, so a half-written model never shows and two runs cannot clash
mkdirSync(values.to, { recursive: true })
const part = join(values.to, `.${NAME}.${process.pid}.${randomBytes(4).toString('hex')}.part`)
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
console.log(saved ? `Saved the face model to ${target}` : `The face model is already there: ${target}`)
