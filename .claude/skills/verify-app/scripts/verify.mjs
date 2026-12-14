#!/usr/bin/env node
// Verification driver for the video-editor `cut` CLI. Usage: node .claude/skills/verify-app/scripts/verify.mjs <doctor|make-talk|measure|journey|cleanup> ...
// Node built-ins only, no shell, so it runs the same on Linux and Windows.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const cli = join(repo, 'src', 'cli.ts')
const evidenceRoot = join(repo, '.scratch-out', 'verify')
const pointer = join(evidenceRoot, 'current.json') // names the live run: evidence folder, temp work folder, pids we started
const [command, ...args] = process.argv.slice(2)
const flag = (name, fallback) => { const i = args.indexOf(name); return i === -1 ? fallback : args[i + 1] }
const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const tool = (name, argv, options = {}) => execFileSync(name, argv, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...options })
const say = (line) => console.log(line)
const readPointer = () => (existsSync(pointer) ? JSON.parse(readFileSync(pointer, 'utf8')) : undefined)
const writePointer = (state) => { mkdirSync(evidenceRoot, { recursive: true }); writeFileSync(pointer, JSON.stringify(state, null, 2)) }
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-')

/** The known pauses of the stand-in talk: sentences, then the silence after each (seconds). */
const SENTENCES = [
  'Hello there, and welcome back to the channel.', 'Today I want to show you how I edit my videos.', 'It is faster than you think.',
  'First, we record the raw clip.', 'Then, the quiet parts just disappear.', 'Thanks for watching.',
]
const GAPS = [0.5, 0.35, 0.6, 0.9, 1.4, 0.45, 0.6] // lead-in, between each sentence, tail

function ensureRun() {
  const state = readPointer()
  if (state !== undefined && existsSync(state.workDir)) return state
  const runDir = join(evidenceRoot, stamp())
  mkdirSync(runDir, { recursive: true })
  const next = { runDir, workDir: mkdtempSync(join(tmpdir(), 'verify-cut-')), pids: [] }
  writePointer(next)
  return next
}

// ---------- doctor: read-only ----------
function doctor() {
  const checks = []
  const check = (name, ok, detail) => { checks.push({ name, ok }); say(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` - ${detail}` : ''}`) }
  const major = Number(process.versions.node.split('.')[0]); const minor = Number(process.versions.node.split('.')[1])
  check('node >= 22.18 (runs .ts directly)', major > 22 || (major === 22 && minor >= 18), process.version)
  check('src/cli.ts exists', existsSync(cli), cli)
  let filters = ''
  for (const name of ['ffmpeg', 'ffprobe']) {
    try { check(`${name} on PATH`, true, tool(name, ['-version']).toString().split('\n')[0]) } catch { check(`${name} on PATH`, false, 'install ffmpeg') }
  }
  try { filters = tool('ffmpeg', ['-hide_banner', '-filters']).toString() } catch { /* reported above */ }
  for (const filter of ['flite', 'anoisesrc', 'silencedetect']) check(`ffmpeg filter ${filter}`, new RegExp(`\\s${filter}\\s`).test(filters))
  try { check('libx264 encoder', /libx264/.test(tool('ffmpeg', ['-hide_banner', '-encoders']).toString())) } catch { check('libx264 encoder', false) }
  const usage = spawnSync(process.execPath, [cli], { encoding: 'utf8' })
  check('CLI answers (no args prints usage, exit 1)', usage.status === 1 && /cut <clip>/.test(usage.stderr), `exit ${usage.status}`)
  // Whisper is only needed for the captions and edit journeys: reported, but does not fail doctor
  const python = process.env.VE_PYTHON ?? 'python3'
  const whisper = spawnSync(python, ['-c', 'import pywhispercpp'], { encoding: 'utf8' })
  say(`${whisper.status === 0 ? 'PASS' : 'MISSING'}  Whisper python module (${python}; captions and edit journeys)${whisper.status === 0 ? '' : ' - install: pip install pywhispercpp, then set VE_PYTHON to that python'}`)
  const model = resolve(repo, process.env.VE_WHISPER_MODEL ?? 'models/ggml-base.en.bin')
  say(`${existsSync(model) ? 'PASS' : 'MISSING'}  Whisper model file ${model}${existsSync(model) ? '' : ' - install: download ggml-base.en.bin into models/ (or set VE_WHISPER_MODEL)'}`)
  const state = readPointer()
  check('no half-finished run holding a work folder', state === undefined || !existsSync(state.workDir), state ? `leftover ${state.workDir}: run cleanup` : '')
  say(checks.every((c) => c.ok) ? 'DOCTOR OK' : 'DOCTOR FAILED')
  process.exit(checks.every((c) => c.ok) ? 0 : 1)
}

// ---------- make-talk ----------
function makeTalk() {
  const run = ensureRun()
  const inbox = join(run.workDir, 'inbox')
  mkdirSync(inbox, { recursive: true })
  const clip = join(inbox, 'talk.mp4')
  const from = flag('--from')
  if (from !== undefined) copyFileSync(from, clip) // a real clip: always work on a copy, never the original
  else {
    const inputs = []; const labels = []
    const add = (extra) => { labels.push(`[${labels.length}:a]`); inputs.push(...extra) }
    GAPS.forEach((gap, i) => {
      add(['-f', 'lavfi', '-t', String(gap), '-i', 'anullsrc=r=48000:cl=mono'])
      if (i < SENTENCES.length) add(['-f', 'lavfi', '-i', `flite=text='${SENTENCES[i]}':voice=slt`])
    })
    const n = labels.length
    const graph = `${labels.map((l, i) => `${l}aresample=48000,aformat=channel_layouts=mono[s${i}]`).join(';')};` +
      `${labels.map((_, i) => `[s${i}]`).join('')}concat=n=${n}:v=0:a=1[talk];[${n}:a]aformat=channel_layouts=mono[room];[talk][room]amix=inputs=2:duration=first:normalize=0[a]`
    tool('ffmpeg', ['-y', '-loglevel', 'error', ...inputs,
      '-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.02:r=48000', // room tone, about -48 dBFS: under the -35 dB noise floor
      '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25',
      '-filter_complex', graph, '-map', `${n + 1}:v`, '-map', '[a]', '-shortest',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip])
  }
  const checksum = sha(clip)
  chmodSync(clip, 0o444); chmodSync(inbox, 0o555) // read-only like the owner's inbox/
  writeFileSync(join(run.runDir, 'talk-truth.json'), JSON.stringify({ sentences: SENTENCES, gapsSeconds: GAPS, note: 'lead-in, gap after each sentence, tail; room tone is pink noise near -48 dBFS' }, null, 2))
  writePointer({ ...run, clip, rawSha256: checksum })
  say(`talk clip: ${clip}\nraw sha256: ${checksum}\nevidence folder: ${run.runDir}`)
}

// ---------- measurement helpers ----------
const probeJson = (path) => JSON.parse(tool('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=index,codec_type,codec_name,duration,width,height,r_frame_rate', '-of', 'json', path]).toString())
const streamSeconds = (probe, type) => Number(probe.streams.find((s) => s.codec_type === type)?.duration)

/** Count of 10 ms windows (480 samples at 48 kHz) of mono audio whose RMS is above `thresholdDb` dBFS. */
function loudWindows(path, thresholdDb = -30) {
  const raw = tool('ffmpeg', ['-v', 'error', '-i', path, '-vn', '-f', 'f32le', '-ac', '1', '-ar', '48000', 'pipe:1'])
  const samples = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))
  let loud = 0; let total = 0
  for (let at = 0; at + 480 <= samples.length; at += 480, total++) {
    let sum = 0
    for (let i = at; i < at + 480; i++) sum += samples[i] * samples[i]
    if (10 * Math.log10(sum / 480 + 1e-12) > thresholdDb) loud++
  }
  return { loud, total }
}

/** Writes the evidence files for one input/output pair into `dir` and returns the numbers. */
function measure(input, output, dir) {
  mkdirSync(dir, { recursive: true })
  const probeIn = probeJson(input); const probeOut = probeJson(output)
  writeFileSync(join(dir, 'ffprobe-input.json'), JSON.stringify(probeIn, null, 2))
  writeFileSync(join(dir, 'ffprobe-output.json'), JSON.stringify(probeOut, null, 2))
  const a = streamSeconds(probeOut, 'audio'); const v = streamSeconds(probeOut, 'video')
  const inWin = loudWindows(input); const outWin = loudWindows(output)
  const keptPercent = (100 * outWin.loud) / inWin.loud
  const outSeconds = Number(probeOut.format.duration)
  for (const [i, fraction] of [0.1, 0.5, 0.9].entries()) {
    tool('ffmpeg', ['-y', '-loglevel', 'error', '-ss', (outSeconds * fraction).toFixed(3), '-i', output, '-frames:v', '1', join(dir, `still-${i + 1}.png`)])
  }
  const numbers = { inputSeconds: Number(probeIn.format.duration), outputSeconds: outSeconds, audioSeconds: a, videoSeconds: v, avDriftSeconds: a - v,
    loudWindowsInput: inWin.loud, loudWindowsOutput: outWin.loud, loudSpeechKeptPercent: Number(keptPercent.toFixed(1)), thresholdDbfs: -30, windowMs: 10 }
  writeFileSync(join(dir, 'numbers.json'), JSON.stringify(numbers, null, 2))
  return numbers
}

// ---------- journey ----------
async function journey(feature) {
  const scripted = { captions: journeyCaptions, zooms: journeyZooms, edit: journeyEdit, learn: journeyLearn, compare: journeyCompare, thumb: journeyThumb }
  if (feature !== 'cut-styles' && scripted[feature] === undefined) { say(`journey "${feature}" is not scripted; follow .claude/skills/verify-app/features/ (scripted: cut-styles, captions, zooms, edit, learn, compare, thumb)`); process.exit(2) }
  const run = readPointer()
  if (run?.clip === undefined && feature !== 'zooms') { say('no talk clip: run make-talk first'); process.exit(1) }
  if (feature === 'zooms' && run === undefined) { say('no work folder: run make-talk first'); process.exit(1) }
  if (feature !== 'cut-styles') return scripted[feature](run)
  const failures = []
  const expect = (label, ok, detail = '') => { say(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` - ${detail}` : ''}`); if (!ok) failures.push(label) }
  const before = sha(run.clip)
  const results = {}
  for (const style of ['calm', 'normal', 'punchy']) {
    const dir = join(run.runDir, style)
    mkdirSync(dir, { recursive: true })
    const outFolder = join(run.workDir, 'out', style)
    const command = [cli, 'cut', run.clip, '--style', style, '--out', outFolder]
    const result = spawnSync(process.execPath, command, { cwd: run.workDir, encoding: 'utf8' })
    writeFileSync(join(dir, 'command.txt'), `node ${command.join(' ')}\nexit ${result.status}\n`)
    writeFileSync(join(dir, 'summary.txt'), result.stdout)
    writeFileSync(join(dir, 'stderr.txt'), result.stderr)
    expect(`${style}: exit 0`, result.status === 0, result.stderr.trim())
    const mp4 = join(outFolder, 'talk.cut.mp4'); const json = join(outFolder, 'talk.cut.json')
    expect(`${style}: talk.cut.mp4 and talk.cut.json exist`, existsSync(mp4) && existsSync(json))
    if (!existsSync(mp4) || !existsSync(json)) continue
    copyFileSync(json, join(dir, 'cut-list.json'))
    const list = JSON.parse(readFileSync(json, 'utf8'))
    const numbers = measure(run.clip, mp4, dir)
    results[style] = { ...numbers, parts: list.parts.length, summary: result.stdout.trim() }
    say(`      ${result.stdout.trim()} | parts ${list.parts.length} | a ${numbers.audioSeconds.toFixed(2)} s v ${numbers.videoSeconds.toFixed(2)} s | loud speech kept ${numbers.loudSpeechKeptPercent}%`)
    expect(`${style}: style recorded in cut list`, list.style === style)
    expect(`${style}: output shorter than input`, numbers.outputSeconds < numbers.inputSeconds)
    expect(`${style}: audio and video within one frame (0.04 s)`, Math.abs(numbers.avDriftSeconds) < 0.04, `drift ${numbers.avDriftSeconds.toFixed(3)} s`)
    expect(`${style}: loud speech kept >= 95%`, numbers.loudSpeechKeptPercent >= 95)
    expect(`${style}: output length matches cut list (+/- 0.1 s)`, Math.abs(numbers.outputSeconds - list.outputSeconds) < 0.1)
  }
  const { calm, normal, punchy } = results
  if (calm && normal && punchy) {
    expect('calm keeps more than normal, normal more than punchy', calm.outputSeconds > normal.outputSeconds && normal.outputSeconds > punchy.outputSeconds,
      `${calm.outputSeconds.toFixed(2)} > ${normal.outputSeconds.toFixed(2)} > ${punchy.outputSeconds.toFixed(2)}`)
    expect('punchy has the most parts', punchy.parts >= normal.parts && normal.parts >= calm.parts, `${calm.parts}/${normal.parts}/${punchy.parts}`)
  }
  const after = sha(run.clip)
  writeFileSync(join(run.runDir, 'raw-checksum.txt'), `before ${before}\nafter  ${after}\n${before === after ? 'UNCHANGED' : 'CHANGED'}\n`)
  expect('raw clip checksum unchanged', before === after)
  writeFileSync(join(run.runDir, 'journey-cut-styles.json'), JSON.stringify({ feature, results, failures }, null, 2))
  say(`evidence: ${run.runDir}`)
  say(failures.length === 0 ? 'JOURNEY PASSED' : `JOURNEY FAILED (${failures.length})`)
  process.exit(failures.length === 0 ? 0 : 1)
}

// ---------- journeys for caption, zoom and edit ----------
// Each runs the real CLI, writes evidence into <runDir>/<journey>/ and measures the result with ffmpeg only.
// `--sabotage <name>` feeds one check wrong data on purpose, to show the check can fail (named in each journey).

/** Every file name `journey edit` assumes about what `edit` leaves in its --out folder. The ONE place to change if the edit step's intermediate files change. */
const EDIT_FILES = { base: 'talk', finished: 'talk.edited.mp4', cutStage: 'talk.cut.mp4' }
/** The caption pill's cream colour (CAPTION_COLOURS.pill #F7F0E1) and how far a pixel may be from it. */
const PILL_RGB = [247, 240, 225]
const PILL_TOLERANCE = 8
const PILL_MIN_PIXELS = 1500
/** A caption line changes when at least this many ink pixels inside the pill switch between two frames. */
const INK_CHANGE_PIXELS = 400
/** Landscape captions keep 5% side margins (captionPlacementFor); a pill must stay inside them. */
const SAFE_MARGIN = 0.05

const sabotageName = () => flag('--sabotage', '')
const newChecker = () => {
  const failures = []
  const expect = (label, ok, detail = '') => { say(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` - ${detail}` : ''}`); if (!ok) failures.push(label) }
  return { failures, expect }
}
const finish = (journeyName, run, failures, extra) => {
  writeFileSync(join(run.runDir, `journey-${journeyName}.json`), JSON.stringify({ ...extra, sabotage: sabotageName() || undefined, failures }, null, 2))
  say(`evidence: ${run.runDir}`)
  say(failures.length === 0 ? 'JOURNEY PASSED' : `JOURNEY FAILED (${failures.length})`)
  process.exit(failures.length === 0 ? 0 : 1)
}
const writeChecksum = (run, journeyName, before, after) => writeFileSync(join(run.runDir, `raw-checksum-${journeyName}.txt`), `before ${before}\nafter  ${after}\n${before === after ? 'UNCHANGED' : 'CHANGED'}\n`)

/** Runs the real CLI as a user would (cwd = work folder) and saves command.txt, summary.txt, stderr.txt in `dir`. */
function driveCli(run, dir, cliArgs) {
  mkdirSync(dir, { recursive: true })
  const result = spawnSync(process.execPath, [cli, ...cliArgs], { cwd: run.workDir, encoding: 'utf8', maxBuffer: 1 << 26 })
  writeFileSync(join(dir, 'command.txt'), `node ${[cli, ...cliArgs].join(' ')}\nexit ${result.status}\n`)
  writeFileSync(join(dir, 'summary.txt'), result.stdout)
  writeFileSync(join(dir, 'stderr.txt'), result.stderr)
  return result
}

/** A not-yet-used output folder name under <work>/out, so a second run of a journey still finds its files under the plain names. */
function freshOut(run, name) {
  let folder = join(run.workDir, 'out', name)
  for (let n = 2; existsSync(folder); n++) folder = join(run.workDir, 'out', `${name}-${n}`)
  return folder
}
const stillAt = (video, seconds, target) => tool('ffmpeg', ['-y', '-loglevel', 'error', '-ss', seconds.toFixed(3), '-i', video, '-frames:v', '1', target])
const stillOfFrame = (video, frame, fps, target) => stillAt(video, (frame + 0.5) / fps, target)
const frameRate = (probe) => { const [n, d] = probe.streams.find((s) => s.codec_type === 'video').r_frame_rate.split('/').map(Number); return n / d }
const sizeOf = (probe) => { const v = probe.streams.find((s) => s.codec_type === 'video'); return { width: v.width, height: v.height } }
const normalWords = (text) => text.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean)

/** Longest common subsequence length of two word lists. */
function commonWords(a, b) {
  let row = new Array(b.length + 1).fill(0)
  for (const x of a) {
    const next = [0]
    b.forEach((y, j) => next.push(x === y ? row[j] + 1 : Math.max(row[j + 1], next[j])))
    row = next
  }
  return row[b.length]
}

/** Seconds at which speech starts: each silence_end (-35 dB, 0.2 s, what `caption` itself uses) that is not the end of the file. */
function speechOnsets(path, seconds) {
  const out = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', path, '-af', 'silencedetect=noise=-35dB:d=0.2', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
  const ends = [...out.matchAll(/silence_end: ([0-9.]+)/g)].map((m) => Number(m[1]))
  return ends.filter((end) => end < seconds - 0.1)
}

/** Per frame: is the cream caption pill there, and the left/right edge of the cream pixels (pixels; right is exclusive). Looks at the lower half only. */
function scanPills(path) {
  const probe = probeJson(path)
  const { width, height } = sizeOf(probe)
  const top = Math.floor(height / 2); const h = height - top
  const raw = tool('ffmpeg', ['-v', 'error', '-i', path, '-vf', `crop=${width}:${h}:0:${top}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'])
  const frameBytes = width * h * 3
  const frames = []
  for (let at = 0; at + frameBytes <= raw.length; at += frameBytes) {
    let count = 0; let left = width; let right = -1
    for (let y = 0; y < h; y++) {
      for (let x = 0, i = at + y * width * 3; x < width; x++, i += 3) {
        if (Math.abs(raw[i] - PILL_RGB[0]) <= PILL_TOLERANCE && Math.abs(raw[i + 1] - PILL_RGB[1]) <= PILL_TOLERANCE && Math.abs(raw[i + 2] - PILL_RGB[2]) <= PILL_TOLERANCE) {
          count++; if (x < left) left = x; if (x + 1 > right) right = x + 1
        }
      }
    }
    const present = count >= PILL_MIN_PIXELS
    // how many dark (ink) pixels switched on or off since the last frame inside the pill: the active word only changes colour (dark to dark), so only a new line of text moves many
    let inkChange = 0
    if (present && frames.length > 0) {
      const dark = (o) => raw[o] < 100 && raw[o + 1] < 100 && raw[o + 2] < 110
      for (let y = 0; y < h; y++) for (let x = left; x < right; x++) { const i = y * width * 3 + x * 3; if (dark(at + i) !== dark(at - frameBytes + i)) inkChange++ }
    }
    frames.push(present ? { present, count, left, right, inkChange } : { present, count, left: 0, right: 0, inkChange: 0 })
  }
  return { fps: frameRate(probe), width, height, frames }
}

// ---------- journey captions ----------
function journeyCaptions(run) {
  const { failures, expect } = newChecker()
  const sabotage = sabotageName()
  const dir = join(run.runDir, 'captions')
  const before = sha(run.clip)
  const outFolder = freshOut(run, 'captions')
  const result = driveCli(run, dir, ['caption', run.clip, '--out', outFolder])
  expect('caption: exit 0', result.status === 0, result.status === 0 ? '' : result.stderr.trim())
  const video = join(outFolder, 'talk.captioned.mp4'); const wordsJson = join(outFolder, 'talk.captioned.words.json')
  expect('caption: talk.captioned.mp4 and .words.json exist', existsSync(video) && existsSync(wordsJson))
  if (result.status !== 0 || !existsSync(video) || !existsSync(wordsJson)) return finish('captions', run, failures, { feature: 'captions' })
  copyFileSync(wordsJson, join(dir, 'words.json'))
  const saved = JSON.parse(readFileSync(wordsJson, 'utf8'))
  const numbers = {}

  // 1. words heard vs the script (filler-free, normalised)
  const script = normalWords(sabotage === 'script' ? SENTENCES.map((s) => s.replace(/\b(video|videos|record|quiet|parts|watching|faster|edit|channel)\b/gi, 'banana')).join(' ') : SENTENCES.join(' '))
  const heard = normalWords(saved.words.filter((w) => w.filler !== true).map((w) => w.text).join(' '))
  const matched = commonWords(script, heard)
  numbers.scriptWords = script.length; numbers.heardWords = heard.length; numbers.matchedWords = matched
  numbers.wordMatchPercent = Number((100 * matched / script.length).toFixed(1))
  numbers.heardText = heard.join(' ')
  expect('word match vs script >= 90%', numbers.wordMatchPercent >= 90, `${numbers.wordMatchPercent}% (${matched}/${script.length}); heard: ${heard.join(' ')}`)

  // 2 + 3. pills on the rendered frames
  const probeOut = probeJson(video)
  const scan = scanPills(video)
  const shown = scan.frames.flatMap((f, n) => (f.present ? [n] : []))
  numbers.frames = scan.frames.length; numbers.framesWithPill = shown.length
  expect('captions are on screen (pill found in frames)', shown.length > 0, `${shown.length} of ${scan.frames.length} frames`)
  const onsets = speechOnsets(run.clip, Number(probeJson(run.clip).format.duration)).map((t) => t + (sabotage === 'onset' ? 0.5 : 0))
  // a caption line comes on screen when the pill appears, or (one line right after another) when its text changes: many ink pixels switch at once
  const appearances = scan.frames.flatMap((f, n) => (f.present && (n === 0 || !scan.frames[n - 1].present || f.inkChange > INK_CHANGE_PIXELS) ? [n / scan.fps] : []))
  numbers.inkChangeLargest = scan.frames.map((f, n) => [n, f.inkChange]).filter(([, c]) => c > 50).map(([n, c]) => `${(n / scan.fps).toFixed(2)}:${c}`)
  numbers.speechOnsets = onsets.map((t) => Number(t.toFixed(3))); numbers.captionLineChanges = appearances.map((t) => Number(t.toFixed(3)))
  const gaps = onsets.map((onset) => Math.min(...appearances.map((a) => Math.abs(a - onset))))
  numbers.onsetToPillSeconds = gaps.map((g) => Number(g.toFixed(3)))
  expect('each speech onset has a caption on screen within 0.15 s', onsets.length > 0 && gaps.every((g) => g <= 0.15), `worst ${Math.max(...gaps).toFixed(3)} s over ${onsets.length} onsets; per onset ${numbers.onsetToPillSeconds.join(" ")}`)
  const safe = sabotage === 'safe-area' ? { left: scan.width * 0.4, right: scan.width * 0.6 } : { left: Math.round(scan.width * SAFE_MARGIN), right: Math.round(scan.width * (1 - SAFE_MARGIN)) }
  const outside = shown.filter((n) => scan.frames[n].left < safe.left || scan.frames[n].right > safe.right)
  const widest = shown.reduce((best, n) => (scan.frames[n].right - scan.frames[n].left > scan.frames[best].right - scan.frames[best].left ? n : best), shown[0])
  numbers.safeArea = safe
  numbers.pillLeftMin = Math.min(...shown.map((n) => scan.frames[n].left)); numbers.pillRightMax = Math.max(...shown.map((n) => scan.frames[n].right))
  expect('every pill inside the safe area', shown.length > 0 && outside.length === 0, `pills x ${numbers.pillLeftMin}..${numbers.pillRightMax} of ${scan.width}, safe ${safe.left}..${safe.right}, ${outside.length} frames outside`)
  if (shown.length > 0) {
    stillOfFrame(video, shown[0], scan.fps, join(dir, 'still-first-caption.png'))
    stillOfFrame(video, widest, scan.fps, join(dir, 'still-widest-pill.png'))
    stillOfFrame(video, shown[shown.length - 1], scan.fps, join(dir, 'still-last-caption.png'))
  }

  // 4. A/V equal
  const a = streamSeconds(probeOut, 'audio'); const v = streamSeconds(probeOut, 'video')
  numbers.audioSeconds = a; numbers.videoSeconds = v; numbers.avDriftSeconds = a - v
  expect('audio and video durations equal (0.04 s)', Math.abs(a - v) < 0.04, `a ${a.toFixed(3)} s v ${v.toFixed(3)} s`)
  writeFileSync(join(dir, 'numbers.json'), JSON.stringify(numbers, null, 2))
  writeFileSync(join(dir, 'ffprobe-output.json'), JSON.stringify(probeOut, null, 2))
  const after = sha(run.clip); writeChecksum(run, 'captions', before, after)
  expect('raw clip checksum unchanged', before === after)
  finish('captions', run, failures, { feature: 'captions', numbers })
}

// ---------- journey zooms ----------
async function journeyZooms(run) {
  const { failures, expect } = newChecker()
  const sabotage = sabotageName()
  const dir = join(run.runDir, 'zooms'); mkdirSync(dir, { recursive: true })
  const { makeMarkerClip, trackMarkers } = await import(pathToFileURL(join(repo, 'src', 'testing', 'marker-clip.ts')).href) // the repo's own marker clip: two squares whose distance is the zoom
  const size = { width: 640, height: 360 }
  // a marker picture with the speech/silence pattern: tone 3 s, silence 2 s, tone 3 s, silence 2 s, tone 8 s (three parts; the last is long enough to push)
  const inbox = join(run.workDir, 'inbox-zoom'); mkdirSync(inbox, { recursive: true })
  const plain = join(run.workDir, 'marker-plain.mp4'); makeMarkerClip(run.workDir, 'marker-plain.mp4', 18, size)
  const pieces = [['tone', 3], ['silence', 2], ['tone', 3], ['silence', 2], ['tone', 8]]
  const audio = pieces.flatMap(([kind, s]) => ['-f', 'lavfi', '-t', String(s), '-i', kind === 'tone' ? 'sine=frequency=440:sample_rate=48000' : 'anullsrc=r=48000:cl=mono'])
  const clip = join(inbox, 'marker.mp4')
  tool('ffmpeg', ['-y', '-loglevel', 'error', '-i', plain, ...audio, '-filter_complex', `${pieces.map((_, i) => `[${i + 1}:a]`).join('')}concat=n=${pieces.length}:v=0:a=1[a]`, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', clip])
  const before = sha(clip)
  chmodSync(clip, 0o444); chmodSync(inbox, 0o555)
  const outFolder = freshOut(run, 'zooms')
  const cutRun = driveCli(run, join(dir, 'cut'), ['cut', clip, '--out', outFolder])
  expect('cut: exit 0', cutRun.status === 0, cutRun.status === 0 ? '' : cutRun.stderr.trim())
  const cutVideo = join(outFolder, 'marker.cut.mp4'); const cutList = join(outFolder, 'marker.cut.json')
  if (cutRun.status !== 0 || !existsSync(cutVideo)) { chmodSync(inbox, 0o755); return finish('zooms', run, failures, { feature: 'zooms' }) }
  const zoomRun = driveCli(run, join(dir, 'zoom'), ['zoom', cutVideo, '--out', outFolder])
  expect('zoom: exit 0', zoomRun.status === 0, zoomRun.status === 0 ? '' : zoomRun.stderr.trim())
  const zoomVideo = join(outFolder, 'marker.cut.zoom.mp4'); const zoomJson = join(outFolder, 'marker.cut.zoom.json')
  if (zoomRun.status !== 0 || !existsSync(zoomVideo)) { chmodSync(inbox, 0o755); return finish('zooms', run, failures, { feature: 'zooms' }) }
  copyFileSync(cutList, join(dir, 'cut-list.json')); copyFileSync(zoomJson, join(dir, 'zoom-plan.json'))
  const parts = JSON.parse(readFileSync(cutList, 'utf8')).parts
  const plan = JSON.parse(readFileSync(zoomJson, 'utf8'))
  const probeZoom = probeJson(zoomVideo); const fps = frameRate(probeZoom)
  const numbers = { parts: parts.length, strength: plan.strength, fps }
  expect('cut made 3 parts (so 2 joins)', parts.length === 3, `${parts.length} parts`)

  // the cut renderer's join frames: running sum of part lengths, rounded to a frame (the same running-sum rounding it uses)
  let planned = 0
  const joinFrames = parts.slice(0, -1).map((p) => { planned += p.end - p.start; return Math.round(planned * fps) })
  const expectedJoins = sabotage === 'join-frames' ? joinFrames.map((f) => f + 2) : joinFrames
  numbers.cutJoinFrames = joinFrames

  const cutFrames = trackMarkers(cutVideo, size); const zoomFrames = trackMarkers(zoomVideo, size)
  expect('zoom video has the same number of frames as the cut video', cutFrames.length === zoomFrames.length, `${cutFrames.length} vs ${zoomFrames.length}`)
  const base = cutFrames.map((f) => f.right.x - f.left.x)
  const ratio = zoomFrames.map((f, n) => (f.right.x - f.left.x) / (base[n] ?? NaN))
  const switchAt = (plan.strength - 1) / 2 + 1
  const switchFrames = ratio.flatMap((r, n) => (n > 0 && (r > switchAt) !== (ratio[n - 1] > switchAt) ? [n] : []))
  numbers.zoomSwitchFrames = switchFrames
  numbers.zoomRatioAtJoins = joinFrames.map((f) => [ratio[f - 1], ratio[f]].map((r) => Number(r.toFixed(4))))
  expect('zoom switch frames equal the cut join frames', JSON.stringify(switchFrames) === JSON.stringify(expectedJoins), `switches ${JSON.stringify(switchFrames)} vs joins ${JSON.stringify(expectedJoins)}`)
  expect('part 1 not zoomed, part 2 zoomed by the strength, part 3 not', ratio[2] < 1.02 && Math.abs(ratio[joinFrames[0] + 3] - plan.strength) < 0.02 && ratio[joinFrames[1] + 1] < 1.02,
    `ratios ${ratio[2].toFixed(3)} / ${ratio[joinFrames[0] + 3].toFixed(3)} / ${ratio[joinFrames[1] + 1].toFixed(3)} (strength ${plan.strength})`)

  // the push on the long last part: from its first frame to the end, the zoom grows smoothly and every frame differs from the one before
  const push = ratio.slice(joinFrames[1])
  const limit = sabotage === 'push' ? 1e-6 : 0.001
  const steps = push.slice(1).map((r, i) => Math.abs(r / push[i] - 1))
  const hashes = tool('ffmpeg', ['-v', 'error', '-i', zoomVideo, '-map', '0:v', '-f', 'framemd5', '-']).toString().split('\n').filter((l) => /^0,/.test(l)).map((l) => l.split(',').pop().trim())
  const repeats = hashes.slice(joinFrames[1] + 1).filter((h, i) => h === hashes[joinFrames[1] + i]).length
  numbers.pushFrames = push.length; numbers.pushFirstRatio = Number(push[0].toFixed(4)); numbers.pushLastRatio = Number(push[push.length - 1].toFixed(4))
  numbers.pushMaxStepPercent = Number((100 * Math.max(...steps)).toFixed(4)); numbers.pushRepeatedFrames = repeats
  expect(`push: max step between frames <= ${Number((limit * 100).toPrecision(2))}%`, Math.max(...steps) <= limit, `max ${numbers.pushMaxStepPercent}% over ${push.length} frames`)
  expect('push: the zoom ends closer than it began (about +3%)', push[push.length - 1] / push[0] > 1.02 && push[push.length - 1] / push[0] < 1.04, `x${(push[push.length - 1] / push[0]).toFixed(4)}`)
  expect('push: no frame repeats the one before it', repeats === 0, `${repeats} repeated frames`)

  // stills either side of each join, plus the zoomed picture and its input side by side in the name
  for (const [i, f] of joinFrames.entries()) {
    stillOfFrame(zoomVideo, f - 1, fps, join(dir, `still-join${i + 1}-before.png`)); stillOfFrame(zoomVideo, f, fps, join(dir, `still-join${i + 1}-after.png`))
  }
  const a = streamSeconds(probeZoom, 'audio'); const v = streamSeconds(probeZoom, 'video')
  numbers.avDriftSeconds = a - v
  expect('audio and video durations equal (0.04 s)', Math.abs(a - v) < 0.04, `a ${a.toFixed(3)} s v ${v.toFixed(3)} s`)
  writeFileSync(join(dir, 'numbers.json'), JSON.stringify(numbers, null, 2))
  writeFileSync(join(dir, 'zoom-ratio-per-frame.json'), JSON.stringify(ratio.map((r) => Number(r.toFixed(5)))))
  const after = sha(clip); writeChecksum(run, 'zooms', before, after)
  expect('raw clip checksum unchanged', before === after)
  chmodSync(inbox, 0o755)
  finish('zooms', run, failures, { feature: 'zooms', numbers })
}

// ---------- journey edit ----------
function journeyEdit(run) {
  const { failures, expect } = newChecker()
  const sabotage = sabotageName()
  const dir = join(run.runDir, 'edit')
  const before = sha(run.clip)
  const outFolder = freshOut(run, 'edit')
  const result = driveCli(run, dir, ['edit', run.clip, '--out', outFolder])
  expect('edit: exit 0', result.status === 0, result.status === 0 ? '' : result.stderr.trim())
  const finished = join(outFolder, EDIT_FILES.finished)
  expect(`edit: ${EDIT_FILES.finished} exists`, existsSync(finished), `folder has ${existsSync(outFolder) ? readdirSync(outFolder).join(', ') : 'nothing'}`)
  if (result.status !== 0 || !existsSync(finished)) return finish('edit', run, failures, { feature: 'edit' })
  const numbers = { folder: readdirSync(outFolder).sort() }
  const probeIn = probeJson(run.clip); const probeOut = probeJson(finished)
  writeFileSync(join(dir, 'ffprobe-output.json'), JSON.stringify(probeOut, null, 2))
  const a = streamSeconds(probeOut, 'audio'); const v = streamSeconds(probeOut, 'video')
  numbers.inputSeconds = Number(probeIn.format.duration); numbers.outputSeconds = Number(probeOut.format.duration); numbers.audioSeconds = a; numbers.videoSeconds = v; numbers.avDriftSeconds = a - v
  expect('finished file shorter than the raw clip (pauses cut)', numbers.outputSeconds < numbers.inputSeconds, `${numbers.inputSeconds.toFixed(2)} -> ${numbers.outputSeconds.toFixed(2)} s`)
  expect('audio and video durations equal (0.04 s)', Math.abs(a - v) < 0.04, `a ${a.toFixed(3)} s v ${v.toFixed(3)} s`)
  const lookedAt = sabotage === 'no-captions' ? join(outFolder, EDIT_FILES.cutStage) : finished
  const scan = scanPills(lookedAt)
  const shown = scan.frames.flatMap((f, n) => (f.present ? [n] : []))
  numbers.framesWithPill = shown.length; numbers.frames = scan.frames.length
  expect('captions present: the cream pill shows on a still of the finished file', shown.length > 0, `${shown.length} of ${scan.frames.length} frames`)
  if (shown.length > 0) stillOfFrame(lookedAt, shown[Math.floor(shown.length / 2)], scan.fps, join(dir, 'still-captioned.png'))
  stillAt(finished, numbers.outputSeconds * 0.1, join(dir, 'still-1.png')); stillAt(finished, numbers.outputSeconds * 0.9, join(dir, 'still-3.png'))
  writeFileSync(join(dir, 'numbers.json'), JSON.stringify(numbers, null, 2))
  const after = sha(run.clip); writeChecksum(run, 'edit', before, after)
  expect('raw clip checksum unchanged', before === after)
  finish('edit', run, failures, { feature: 'edit', numbers })
}

// ---------- journeys learn and compare (closed loop on our own edit, real Whisper) ----------
/** The made-up style the reference edit is made in: numbers no built-in has, so learning them back proves measuring, not snapping to a built-in. */
const CUSTOM_STYLE = { id: 'verify-custom', version: 1, extends: 'normal', cut: { padding: 0.16, minSilence: 0.4 }, zoom: { strength: 1.09 } }

/** Edits the talk clip in CUSTOM_STYLE (`edit --style <preset file>`) and copies the finished file into a fresh reference folder; returns its path, or undefined (and a failure) when the edit failed. */
function editReference(run, dir, expect, name) {
  const presetFile = join(run.workDir, 'verify-custom.style.json')
  if (!existsSync(presetFile)) writeFileSync(presetFile, JSON.stringify(CUSTOM_STYLE, null, 2))
  const outFolder = freshOut(run, `${name}-edit`)
  const edited = driveCli(run, join(dir, 'edit'), ['edit', run.clip, '--style', presetFile, '--out', outFolder])
  expect(`edit in a custom style (padding ${CUSTOM_STYLE.cut.padding} s, zoom ${CUSTOM_STYLE.zoom.strength}): exit 0`, edited.status === 0, edited.status === 0 ? '' : edited.stderr.trim())
  const finished = join(outFolder, EDIT_FILES.finished)
  if (edited.status !== 0 || !existsSync(finished)) return undefined
  const references = freshOut(run, `${name}-references`)
  mkdirSync(references, { recursive: true })
  copyFileSync(finished, join(references, 'talk.mp4'))
  return { presetFile, references, video: join(references, 'talk.mp4') }
}

async function journeyLearn(run) {
  const { failures, expect } = newChecker()
  const sabotage = sabotageName()
  const dir = join(run.runDir, 'learn'); mkdirSync(dir, { recursive: true })
  const before = sha(run.clip)
  const reference = editReference(run, dir, expect, 'learn')
  if (reference === undefined) return finish('learn', run, failures, { feature: 'learn' })
  const referenceSha = sha(reference.video)
  const outFolder = freshOut(run, 'learned')
  const learned = driveCli(run, join(dir, 'learn'), ['learn', reference.references, '--name', 'learned', '--out', outFolder])
  expect('learn: exit 0', learned.status === 0, learned.status === 0 ? '' : learned.stderr.trim())
  const presetPath = join(outFolder, 'learned.style.json'); const reportPath = join(outFolder, 'learned.style.md')
  expect('learn: learned.style.json and learned.style.md exist', existsSync(presetPath) && existsSync(reportPath))
  if (learned.status !== 0 || !existsSync(presetPath) || !existsSync(reportPath)) return finish('learn', run, failures, { feature: 'learn' })
  copyFileSync(presetPath, join(dir, 'learned.style.json')); copyFileSync(reportPath, join(dir, 'learned.style.md'))
  const { parseStyle } = await import(pathToFileURL(join(repo, 'src', 'domain', 'style.ts')).href)
  const { deltaE } = await import(pathToFileURL(join(repo, 'src', 'domain', 'colour.ts')).href)
  let style
  try { style = parseStyle(readFileSync(presetPath, 'utf8'), presetPath) } catch (error) { expect('the learned preset is one edit --style reads', false, String(error.message)) }
  if (style === undefined) return finish('learn', run, failures, { feature: 'learn' })
  const truth = sabotage === 'truth' ? { padding: CUSTOM_STYLE.cut.padding * 1.5, closer: (CUSTOM_STYLE.zoom.strength - 1) * 1.5 } : { padding: CUSTOM_STYLE.cut.padding, closer: CUSTOM_STYLE.zoom.strength - 1 }
  const numbers = {
    padding: style.cut.padding, truthPadding: truth.padding, closer: Number((style.zoom.strength - 1).toFixed(4)), truthCloser: truth.closer,
    captionCenterY: style.caption.landscape.centerY, captionSizePx: style.caption.landscape.sizePx, pill: style.caption.colours.pill, ink: style.caption.colours.ink, reference: style.reference,
  }
  const within = (value, wanted) => Math.abs(value / wanted - 1) <= 0.1
  expect('padding learned back within 10%', within(style.cut.padding, truth.padding), `${style.cut.padding} s vs ${truth.padding} s`)
  expect('punch-in learned back within 10% (how much closer)', within(style.zoom.strength - 1, truth.closer), `${numbers.closer} vs ${truth.closer}`)
  expect('caption height within 3% of the frame', Math.abs(style.caption.landscape.centerY - 0.83) <= 0.03, `${style.caption.landscape.centerY} vs 0.83`)
  expect('caption size within 10%', within(style.caption.landscape.sizePx, 72), `${style.caption.landscape.sizePx} px vs 72 px`)
  expect('caption colours within ΔE 10 of cream and ink', deltaE(style.caption.colours.pill, '#F7F0E1') < 10 && deltaE(style.caption.colours.ink, '#1B1F2E') < 10, `${style.caption.colours.pill} / ${style.caption.colours.ink}`)
  expect('reference numbers kept for compare (pace, cut rate, loudness, words per line)', ['pace', 'cutEvery', 'loudness', 'landscapeWordsPerLine'].every((id) => typeof style.reference?.[id] === 'number'), JSON.stringify(style.reference))
  const report = readFileSync(reportPath, 'utf8')
  expect('report records the picture look', /- Picture look: brightness \d+%, contrast \d+%, saturation \d+%, warmth [+-]\d+/.test(report))
  expect('report says what it learned in plain words', report.includes('Punch-in zoom at cuts: 1.09 (9% closer)') && report.includes('Pauses kept at cuts: about'))
  writeFileSync(join(dir, 'numbers.json'), JSON.stringify(numbers, null, 2))
  expect('reference video unchanged (checksum)', sha(reference.video) === referenceSha)
  expect('learn wrote nothing into the reference folder', readdirSync(reference.references).join(',') === 'talk.mp4', readdirSync(reference.references).join(', '))
  const after = sha(run.clip); writeChecksum(run, 'learn', before, after)
  expect('raw clip checksum unchanged', before === after)
  finish('learn', run, failures, { feature: 'learn', numbers })
}

function journeyCompare(run) {
  const { failures, expect } = newChecker()
  const sabotage = sabotageName()
  const dir = join(run.runDir, 'compare'); mkdirSync(dir, { recursive: true })
  const before = sha(run.clip)
  const reference = editReference(run, dir, expect, 'compare')
  if (reference === undefined) return finish('compare', run, failures, { feature: 'compare' })
  const videoSha = sha(reference.video)
  const scoreOf = (stdout) => Number(/: (\d+) out of 100/.exec(stdout)?.[1] ?? NaN)
  // the style the edit was made in; the sabotage compares against punchy where the edit's own style is expected
  const own = sabotage === 'style' ? 'punchy' : reference.presetFile
  const reports = freshOut(run, 'compare-reports')
  const same = driveCli(run, join(dir, 'against-own-style'), ['compare', reference.video, '--style', own, '--out', reports])
  const other = driveCli(run, join(dir, 'against-punchy'), ['compare', reference.video, '--style', 'punchy'])
  expect('compare: exit 0 (both)', same.status === 0 && other.status === 0, `${same.status} / ${other.status} ${same.stderr.trim()} ${other.stderr.trim()}`)
  const numbers = { ownScore: scoreOf(same.stdout), punchyScore: scoreOf(other.stdout) }
  say(same.stdout.trim()); say(other.stdout.trim())
  expect('an edit scores at least 90 against the style it was made in', numbers.ownScore >= 90, `${numbers.ownScore}`)
  expect('and at least 15 lower against punchy', numbers.ownScore - numbers.punchyScore >= 15, `${numbers.ownScore} vs ${numbers.punchyScore}`)
  expect('against punchy it says what to change (pauses much longer, zoom a bit small)', /pauses much longer/.test(other.stdout) && /zoom a bit small/.test(other.stdout))
  const reportFile = join(reports, 'talk.compare.md')
  expect('--out wrote talk.compare.md', existsSync(reportFile), existsSync(reports) ? readdirSync(reports).join(', ') : 'no folder')
  if (existsSync(reportFile)) copyFileSync(reportFile, join(dir, 'talk.compare.md'))
  writeFileSync(join(dir, 'numbers.json'), JSON.stringify(numbers, null, 2))
  expect('compared video unchanged (checksum)', sha(reference.video) === videoSha)
  expect('compare without --out wrote nothing next to the video', readdirSync(reference.references).join(',') === 'talk.mp4', readdirSync(reference.references).join(', '))
  const after = sha(run.clip); writeChecksum(run, 'compare', before, after)
  expect('raw clip checksum unchanged', before === after)
  finish('compare', run, failures, { feature: 'compare', numbers })
}

// ---------- journey thumb (real MediaPipe and Whisper) ----------
/** Every file name `journey thumb` assumes about what `thumb` leaves in its --out folder. The ONE place to change if the thumb step's files change. */
const THUMB_FILES = { thumbnails: ['talk-face.thumb.1.png', 'talk-face.thumb.2.png', 'talk-face.thumb.3.png'], check: 'talk-face.thumb.check.png', data: 'talk-face.thumb.json' }
/** The public-domain portrait the face tests use (e2e/fixtures/README.md). */
const PORTRAIT = join(repo, 'e2e', 'fixtures', 'portrait.jpg')
/** YouTube's time stamp covers the bottom-right 140x60 of a 1280x720 thumbnail; the wash's own grain reaches about 13 from its flat colour. */
const CORNER = { x: 1140, y: 660, width: 140, height: 60 }
const CORNER_TOLERANCE = 18

/** The largest colour distance (ΔE) from `colour` of any pixel in `rect` of `png`, read with ffmpeg. */
function worstDistance(png, rect, colour, deltaE) {
  const raw = tool('ffmpeg', ['-loglevel', 'error', '-i', png, '-vf', `crop=${rect.width}:${rect.height}:${rect.x}:${rect.y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
  let worst = 0
  for (let i = 0; i + 2 < raw.length; i += 3) {
    const hex = `#${[raw[i], raw[i + 1], raw[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
    worst = Math.max(worst, deltaE(hex, colour))
  }
  return worst
}

async function journeyThumb(run) {
  const { failures, expect } = newChecker()
  const sabotage = sabotageName()
  const dir = join(run.runDir, 'thumb'); mkdirSync(dir, { recursive: true })
  const { deltaE } = await import(pathToFileURL(join(repo, 'src', 'domain', 'colour.ts')).href)
  const { BRAND } = await import(pathToFileURL(join(repo, 'src', 'domain', 'brand-art.ts')).href)
  // a talking head: the portrait, 600 px high on grey at 1280x720, speaking the talk clip's flite sentences
  const inbox = join(run.workDir, 'inbox-thumb'); mkdirSync(inbox, { recursive: true })
  const clip = join(inbox, 'talk-face.mp4')
  if (!existsSync(clip)) {
    tool('ffmpeg', ['-n', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x606070:s=1280x720:r=25', '-loop', '1', '-framerate', '25', '-i', PORTRAIT, '-i', run.clip,
      '-filter_complex', '[1:v]scale=-2:600[p];[0:v][p]overlay=(W-w)/2:(H-h)/2,format=yuv420p[v]', '-map', '[v]', '-map', '2:a', '-shortest', '-c:v', 'libx264', '-c:a', 'aac', clip])
  }
  chmodSync(clip, 0o444); chmodSync(inbox, 0o555)
  const before = sha(clip)
  const outFolder = freshOut(run, 'thumb')
  const started = Date.now()
  const result = driveCli(run, dir, ['thumb', clip, '--out', outFolder])
  const numbers = { seconds: (Date.now() - started) / 1000 }
  expect('thumb: exit 0', result.status === 0, result.status === 0 ? `${numbers.seconds.toFixed(1)} s` : result.stderr.trim())
  const files = [...THUMB_FILES.thumbnails, THUMB_FILES.check, THUMB_FILES.data].map((name) => join(outFolder, name))
  expect('the three thumbnails, the check picture and the data file exist', files.every((f) => existsSync(f)), existsSync(outFolder) ? readdirSync(outFolder).join(', ') : 'no folder')
  if (result.status !== 0 || !files.every((f) => existsSync(f))) { chmodSync(inbox, 0o755); return finish('thumb', run, failures, { feature: 'thumb', numbers }) }
  const title = /Thumbnails for "([^"]+)"/.exec(result.stdout)?.[1] ?? ''
  const script = new Set(normalWords(SENTENCES.join(' ')))
  numbers.title = title
  expect('the title is made from what was said (every title word is in the script)', title !== '' && normalWords(title).every((w) => script.has(w)), `"${title}"`)
  const maxBytes = sabotage === 'size' ? 1024 : 2 * 1024 * 1024
  const washes = [BRAND.lavender, BRAND.pink, BRAND.pink]
  // the sabotage looks where the person stands instead of the time-stamp corner
  const corner = sabotage === 'corner' ? { ...CORNER, x: 900 } : CORNER
  numbers.thumbnails = THUMB_FILES.thumbnails.map((name, i) => {
    const path = join(outFolder, name)
    const size = sizeOf(probeJson(path))
    const bytes = readFileSync(path).length
    const cornerDistance = Number(worstDistance(path, corner, washes[i], deltaE).toFixed(1))
    copyFileSync(path, join(dir, name))
    expect(`${name}: 1280x720`, size.width === 1280 && size.height === 720, `${size.width}x${size.height}`)
    expect(`${name}: under 2 MB (YouTube's limit)`, bytes < maxBytes, `${(bytes / 1024).toFixed(0)} KB`)
    expect(`${name}: bottom-right 140x60 is plain wash (worst ΔE under ${CORNER_TOLERANCE})`, cornerDistance < CORNER_TOLERANCE, `worst ΔE ${cornerDistance}`)
    return { name, ...size, bytes, cornerDistance }
  })
  copyFileSync(join(outFolder, THUMB_FILES.check), join(dir, THUMB_FILES.check)); copyFileSync(join(outFolder, THUMB_FILES.data), join(dir, THUMB_FILES.data))
  const check = sizeOf(probeJson(join(outFolder, THUMB_FILES.check)))
  expect('the check picture is wider than one thumbnail (three side by side)', check.width > 1280, `${check.width}x${check.height}`)
  writeFileSync(join(dir, 'numbers.json'), JSON.stringify(numbers, null, 2))
  const after = sha(clip); writeChecksum(run, 'thumb', before, after)
  expect('raw clip checksum unchanged', before === after)
  expect('thumb wrote nothing into the clip\'s folder', readdirSync(inbox).join(',') === 'talk-face.mp4', readdirSync(inbox).join(', '))
  chmodSync(inbox, 0o755)
  finish('thumb', run, failures, { feature: 'thumb', numbers })
}

// ---------- cleanup: removes the temp work folder and processes we started, never the evidence ----------
function cleanup() {
  const state = readPointer()
  if (state === undefined) { say('nothing to clean'); return }
  for (const pid of state.pids ?? []) { try { process.kill(pid) } catch { /* already gone */ } }
  if (existsSync(state.workDir)) {
    for (const name of ['inbox', 'inbox-zoom', 'inbox-thumb']) {
      const inbox = join(state.workDir, name)
      try { chmodSync(inbox, 0o755); for (const f of readdirSync(inbox)) chmodSync(join(inbox, f), 0o644) } catch { /* no such inbox */ }
    }
    if (!basename(state.workDir).startsWith('verify-cut-')) { say(`refusing to remove ${state.workDir}`); process.exit(1) }
    rmSync(state.workDir, { recursive: true, force: true })
  }
  rmSync(pointer, { force: true })
  say(`removed ${state.workDir}; evidence kept at ${state.runDir}`)
}

switch (command) {
  case 'doctor': doctor(); break
  case 'make-talk': makeTalk(); break
  case 'measure': say(JSON.stringify(measure(args[0], args[1], resolve(args[2] ?? join(ensureRun().runDir, 'measure'))), null, 2)); break
  case 'journey': await journey(args[0]); break
  case 'cleanup': cleanup(); break
  default: say('usage: verify.mjs doctor | make-talk [--from <clip>] | measure <input> <output> [evidenceDir] | journey cut-styles|captions|zooms|edit|learn|compare|thumb [--sabotage <name>] | cleanup'); process.exit(2)
}
