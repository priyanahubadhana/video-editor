import { afterEach, describe, expect, it } from 'vitest'
import { SetupError } from '../domain/user-error.ts'
import { useTempDirs } from '../testing/run-cli.ts'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { createFfmpeg, parseProbe, realFfmpeg } from './ffmpeg.ts'
import { planRender } from '../render/plan-render.ts'
import { mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { buildAss, subtitlesFilter } from '../render/captions-ass.ts'
import { makeClip, makeTempDir, probeSeconds } from '../testing/make-clip.ts'


describe('parseProbe', () => {
  it('takes the length from the video stream, not the container', () => {
    const out = JSON.stringify({
      streams: [{ r_frame_rate: '25/1', duration: '6.000000' }], format: { duration: '6.5' },
    })
    expect(parseProbe(out, 'a.mp4')).toEqual({ seconds: 6, fps: 25 })
  })

  it('falls back to the container length when the video stream has none', () => {
    const out = JSON.stringify({ streams: [{ r_frame_rate: '30000/1001' }], format: { duration: '4.5' } })
    const info = parseProbe(out, 'a.mp4')
    expect(info.seconds).toBe(4.5)
    expect(info.fps).toBeCloseTo(29.97, 2)
  })

  it('fails with a clear error when there is no video stream', () => {
    const out = JSON.stringify({ streams: [], format: { duration: '4.5' } })
    expect(() => parseProbe(out, 'song.mp3')).toThrow(/song\.mp3.*no video stream/)
  })

  it('fails with a clear error when ffprobe output is not what we expect', () => {
    expect(() => parseProbe('{"format":{}}', 'a.mp4')).toThrow(/a\.mp4/)
    expect(() => parseProbe('not json', 'a.mp4')).toThrow(/a\.mp4/)
  })
})

describe('render command lines', () => {
  it('stay small however many parts there are (600 parts, longest command under 8,000 characters)', async () => {
    const dir = makeTempDir('render-commands-')
    try {
      const parts = Array.from({ length: 600 }, (_, i) => ({ start: i * 2, end: i * 2 + 1.5 }))
      const commands: string[] = []
      let listedParts = 0
      const ffmpeg = createFfmpeg((_tool, args) => ({ stdout: args.includes('-encoders') ? ' V....D libx264  H.264\n' : '48000\n', stderr: '' }), async (tool, args) => {
        commands.push([tool, ...args].join(' '))
        const list = args[args.indexOf('-i') + 1]
        if (args.includes('concat') && list !== undefined) listedParts = readFileSync(list, 'utf8').trim().split('\n').length
      })

      await ffmpeg.render('talk.mp4', planRender(parts, { fps: 25 }), join(dir, 'talk.cut.mp4'))

      expect(listedParts).toBe(600)
      expect(Math.max(...commands.map((command) => command.length))).toBeLessThan(8000)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('render without libx264', () => {
  it('says plainly that this ffmpeg cannot encode H.264, before any part is rendered', async () => {
    const dir = makeTempDir('render-no-x264-')
    try {
      const started: string[] = []
      const ffmpeg = createFfmpeg(
        (_tool, args) => ({ stdout: args.includes('-encoders') ? ' V....D libopenh264  OpenH264 H.264\n' : '48000\n', stderr: '' }),
        async (tool) => { started.push(tool) },
      )

      const render = ffmpeg.render('talk.mp4', planRender([{ start: 0, end: 1 }], { fps: 25 }), join(dir, 'talk.cut.mp4'))

      await expect(render).rejects.toThrow(/libx264.*H\.264/)
      expect(started).toEqual([])
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('detectSilence', () => {
  it('reuses the length the caller already probed: no second ffprobe run, and an open silence ends at that length', () => {
    const dir = makeTempDir('detect-silence-')
    try {
      const clip = join(dir, 'talk.mp4')
      writeFileSync(clip, 'x')
      const tools: string[] = []
      const ffmpeg = createFfmpeg((tool) => {
        tools.push(tool)
        return { stdout: '', stderr: '[silencedetect @ 0x1] silence_start: 3\n' }
      }, async () => {})

      const silences = ffmpeg.detectSilence(clip, { noiseDb: -35, minSilence: 0.5 }, { seconds: 4, fps: 25 })

      expect(tools).toEqual(['ffmpeg'])
      expect(silences).toEqual([{ start: 3, end: 4 }])
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('videoSize', () => {
  it('reads the width and height of the first video stream with ffprobe', () => {
    const calls: string[][] = []
    const ffmpeg = createFfmpeg((_tool, args) => { calls.push([...args]); return { stdout: '1920,1080\n', stderr: '' } }, async () => {})

    expect(ffmpeg.videoSize('talk.mp4')).toEqual({ width: 1920, height: 1080 })
    expect(calls[0]).toEqual(expect.arrayContaining(['-select_streams', 'V:0', 'stream=width,height', 'talk.mp4']))
  })
})

describe('extractAudio', () => {
  it('decodes the first audio track to 16 kHz mono WAV without overwriting anything', async () => {
    const calls: string[][] = []
    const ffmpeg = createFfmpeg(() => ({ stdout: '', stderr: '' }), async (_tool, args) => { calls.push([...args]) })

    await ffmpeg.extractAudio('talk.mp4', '/work/audio.wav')

    expect(calls).toEqual([['-n', '-loglevel', 'error', '-i', 'talk.mp4', '-vn', '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '/work/audio.wav']])
  })
})

describe('reencode', () => {
  it('puts a long filter graph in a script file instead of on the command line, and removes the script afterwards', async () => {
    const calls: string[][] = []
    const scripts: string[] = []
    const ffmpeg = createFfmpeg(() => ({ stdout: '', stderr: '' }), async (_tool, args) => {
      calls.push([...args])
      const script = args[args.indexOf('-filter_script:v') + 1]
      if (args.includes('-filter_script:v') && script !== undefined) scripts.push(script, readFileSync(script, 'utf8'))
    })
    const long = `setsar=1,${'null,'.repeat(400)}null`

    await ffmpeg.reencode('talk.mp4', [long], '/out/talk.zoom.partial.mp4')

    expect(scripts[1]).toBe(long)
    expect(calls[0]?.join(' ')).not.toContain('null,null')
    expect(calls[0]?.at(-1)).toBe('/out/talk.zoom.partial.mp4')
    expect(existsSync(scripts[0] ?? '')).toBe(false)
  })
})

describe('burnSubtitles', () => {
  it('burns the ass file with the font folder: video re-encoded x264 CRF 18 medium, audio copied, nothing overwritten', async () => {
    const calls: string[][] = []
    const ffmpeg = createFfmpeg(() => ({ stdout: '', stderr: '' }), async (_tool, args) => { calls.push([...args]) })

    await ffmpeg.reencode('talk.mp4', [subtitlesFilter('/work/captions.ass', '/repo/assets/fonts')], '/out/talk.captioned.partial.mp4')

    expect(calls).toEqual([[
      '-n', '-loglevel', 'error', '-i', 'talk.mp4',
      '-vf', 'ass=filename=/work/captions.ass:fontsdir=/repo/assets/fonts',
      '-map', '0:v:0', '-map', '0:a?',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart',
      '/out/talk.captioned.partial.mp4',
    ]])
  })

  it("works with real ffmpeg when the folders have spaces, quotes, colons, commas and brackets in their names", async () => {
    const dir = makeTempDir('burn-paths-')
    try {
      const clip = makeClip(dir, 'talk.mp4', [{ kind: 'tone', seconds: 1 }])
      const odd = join(dir, "it's: a [odd], dir;")
      const fonts = join(odd, 'fonts')
      mkdirSync(fonts, { recursive: true })
      copyFileSync(join(import.meta.dirname, '../../assets/fonts/AtkinsonHyperlegible-Bold.ttf'), join(fonts, 'AtkinsonHyperlegible-Bold.ttf'))
      const ass = join(odd, 'captions.ass')
      writeFileSync(ass, buildAss([{ text: 'Hi there', start: 0, end: 1, words: [] }], { width: 320, height: 180 }))
      const output = join(dir, 'talk.captioned.mp4')

      await realFfmpeg.reencode(clip, [subtitlesFilter(ass, fonts)], output)

      expect(existsSync(output)).toBe(true)
      expect(probeSeconds(output)).toBeCloseTo(1, 1)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('shotChanges', () => {
  it('asks scdet for changes over the threshold and gives the time of each new shot', () => {
    const calls: string[][] = []
    const ffmpeg = createFfmpeg((_tool, args) => {
      calls.push([...args])
      return { stdout: '', stderr: '[Parsed_scdet_1 @ 0x1] lavfi.scd.score: 5.831, lavfi.scd.time: 2.24\n[Parsed_scdet_1 @ 0x1] lavfi.scd.score: 2.5, lavfi.scd.time: 4.68\n' }
    }, async () => {})

    expect(ffmpeg.shotChanges('talk.mp4', 2)).toEqual([2.24, 4.68])
    expect(calls[0]?.join(' ')).toContain('scdet=threshold=2')
  })
})

describe('loudness', () => {
  it('reads the integrated loudness from the ebur128 summary', () => {
    const ffmpeg = createFfmpeg(() => ({ stdout: '', stderr: '[Parsed_ebur128_0 @ 0x1] t: 1.0 TARGET:-23 LUFS M: -20.1 S:-120.7 I: -19.1 LUFS\n[Parsed_ebur128_0 @ 0x1] Summary:\n\n  Integrated loudness:\n    I:         -15.8 LUFS\n    Threshold: -26.0 LUFS\n' }), async () => {})

    expect(ffmpeg.loudness('talk.mp4')).toBe(-15.8)
  })
})

describe('greyFrame', () => {
  it('gives the frame at a time as grey bytes of the asked size, leaving no work file behind', () => {
    let written = ''
    const ffmpeg = createFfmpeg((_tool, args) => {
      written = args[args.length - 1] ?? ''
      expect(args.join(' ')).toContain('-ss 2.5')
      expect(args.join(' ')).toContain('scale=4:2')
      writeFileSync(written, Buffer.from([0, 50, 100, 150, 200, 250, 255, 1]))
      return { stdout: '', stderr: '' }
    }, async () => {})

    const frame = ffmpeg.greyFrame('talk.mp4', 2.5, { width: 4, height: 2 })

    expect(frame).toEqual({ width: 4, height: 2, pixels: new Uint8Array([0, 50, 100, 150, 200, 250, 255, 1]) })
    expect(existsSync(written)).toBe(false)
  })
})

describe('colourFrames', () => {
  it('gives the frames of a stretch, so many a second, as RGB bytes of the asked size, leaving no work file behind', () => {
    let written = ''
    let command = ''
    const ffmpeg = createFfmpeg((_tool, args) => {
      written = args[args.length - 1] ?? ''
      command = args.join(' ')
      writeFileSync(written, Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]))
      return { stdout: '', stderr: '' }
    }, async () => {})

    const frames = ffmpeg.colourFrames('talk.mp4', { from: 10, seconds: 10, fps: 2 }, { width: 2, height: 1 })

    expect(frames).toEqual([{ width: 2, height: 1, pixels: new Uint8Array([1, 2, 3, 4, 5, 6]) }, { width: 2, height: 1, pixels: new Uint8Array([7, 8, 9, 10, 11, 12]) }])
    expect(command).toContain('-ss 10 -t 10 -i talk.mp4')
    expect(command).toContain('fps=2,scale=2:1:flags=area,format=rgb24')
    expect(existsSync(written)).toBe(false)
  })
})

describe('colourFrames that come back far bigger than asked', () => {
  it('refuses them, by their size on disk, instead of reading them into memory', () => {
    const ffmpeg = createFfmpeg((_tool, args) => {
      // 100 frames of 2 x 1 when 10 s at 2 a second were asked for (about 21 at most)
      writeFileSync(args[args.length - 1] ?? '', Buffer.alloc(100 * 2 * 1 * 3))
      return { stdout: '', stderr: '' }
    }, async () => {})

    expect(() => ffmpeg.colourFrames('talk.mp4', { from: 10, seconds: 10, fps: 2 }, { width: 2, height: 1 })).toThrow(/more than the 21 frames asked for/)
  })
})

describe('clip names that look like ffmpeg options or protocols', () => {
  it.each(['concat:x.mp4', '-x.mp4'])('passes %s to ffmpeg and ffprobe as an absolute path, never as it was typed', async (name) => {
    const inputs: string[] = []
    const record = (args: readonly string[]): void => { inputs.push(...args.filter((arg) => arg === name || arg === resolve(name))) }
    const ffmpeg = createFfmpeg((_tool, args) => {
      record(args)
      return { stdout: '', stderr: 'Integrated loudness:\n    I:         -14.0 LUFS' }
    }, async (_tool, args) => { record(args) })

    ffmpeg.hasAudio(name)
    ffmpeg.detectSilence(name, { noiseDb: -35, minSilence: 0.5 }, { seconds: 4, fps: 25 })
    ffmpeg.shotChanges(name, 0.3)
    ffmpeg.loudness(name)
    await ffmpeg.extractAudio(name, '/tmp/never-written.wav')

    expect(inputs).toEqual(Array.from({ length: 5 }, () => resolve(name)))
  })
})

describe('a machine without ffmpeg', () => {
  const path = process.env.PATH
  const tempDir = useTempDirs('no-tools-')
  afterEach(() => { process.env.PATH = path })

  it('gives a SetupError (the machine, not the clip), so learn stops instead of skipping every video', async () => {
    process.env.PATH = tempDir()

    const failures = [() => realFfmpeg.hasAudio('talk.mp4'), () => realFfmpeg.extractAudio('talk.mp4', '/tmp/never-written.wav')].map(async (call) => {
      try { await call() } catch (error) { return error instanceof SetupError ? error.message : `not a SetupError: ${String(error)}` }
      return 'no error'
    })

    expect(await Promise.all(failures)).toEqual([
      'ffprobe is not installed or not on PATH. Install ffmpeg and try again.',
      'ffmpeg is not installed or not on PATH. Install ffmpeg and try again.',
    ])
  })
})

describe('ffmpeg on a full disk', () => {
  const path = process.env.PATH
  const tempDir = useTempDirs('full-disk-')
  afterEach(() => { process.env.PATH = path })

  it('gives a SetupError saying the disk is full, not that the clip is broken', async () => {
    const bin = tempDir()
    writeFileSync(join(bin, 'ffmpeg'), `#!${process.execPath}\nconsole.error('/tmp/x/audio.wav: No space left on device')\nprocess.exit(1)\n`, { mode: 0o755 })
    writeFileSync(join(bin, 'ffmpeg.cmd'), `@"${process.execPath}" "%~dp0ffmpeg" %*\r\n`)
    process.env.PATH = bin

    const failure = await realFfmpeg.extractAudio('talk.mp4', join(bin, 'audio.wav')).then(() => undefined, (error: unknown) => error)

    expect(failure instanceof SetupError ? failure.message : failure).toBe('The disk is full (no space left on device). Free some space and run it again.')
  })
})


describe('pictureLook', () => {
  it('reads a flat warm orange picture as mid-bright, flat, strongly coloured and warm (signalstats)', async () => {
    const dir = makeTempDir('picture-look-')
    try {
      const clip = join(dir, 'orange.mp4')
      execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0xD08030:s=160x90:r=25:d=3', '-pix_fmt', 'yuv420p', clip])

      const look = await realFfmpeg.pictureLook(clip)

      expect(look).toMatchObject({ brightness: expect.closeTo(0.55, 1) as number, contrast: expect.closeTo(0, 1) as number })
      expect(look).toMatchObject({ saturation: expect.toSatisfy((value: number) => value > 0.3) as number, warmth: expect.toSatisfy((value: number) => value > 40) as number })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
