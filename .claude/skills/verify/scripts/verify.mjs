#!/usr/bin/env node
// Verification driver for the video-editor `cut` CLI. Usage: node .claude/skills/verify/scripts/verify.mjs <doctor|make-talk|measure|journey|cleanup> ...
// Node built-ins only, no shell, so it runs the same on Linux and Windows.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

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
function journey(feature) {
  if (feature !== 'cut-styles') { say(`journey "${feature}" is not scripted; follow .claude/skills/verify/features/ (scripted: cut-styles)`); process.exit(2) }
  const run = readPointer()
  if (run?.clip === undefined) { say('no talk clip: run make-talk first'); process.exit(1) }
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

// ---------- cleanup: removes the temp work folder and processes we started, never the evidence ----------
function cleanup() {
  const state = readPointer()
  if (state === undefined) { say('nothing to clean'); return }
  for (const pid of state.pids ?? []) { try { process.kill(pid) } catch { /* already gone */ } }
  if (existsSync(state.workDir)) {
    const inbox = join(state.workDir, 'inbox')
    try { chmodSync(inbox, 0o755); for (const f of readdirSync(inbox)) chmodSync(join(inbox, f), 0o644) } catch { /* no inbox */ }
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
  case 'journey': journey(args[0]); break
  case 'cleanup': cleanup(); break
  default: say('usage: verify.mjs doctor | make-talk [--from <clip>] | measure <input> <output> [evidenceDir] | journey cut-styles | cleanup'); process.exit(2)
}
