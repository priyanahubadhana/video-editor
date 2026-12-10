import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { realOutputFolder } from './output-folder.ts'
import { useTempDirs } from '../testing/run-cli.ts'

describe('realOutputFolder: giving a name back', () => {
  const tempDir = useTempDirs('output-folder-')

  it("never deletes a partial-video name somebody else already had (the claim moves on to the next name)", () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.cut.partial.mp4'), 'the owner\'s own file')

    const claim = realOutputFolder(dir).claim('talk', 'cut', ['mp4'])
    claim.abandon()

    expect(readFileSync(join(dir, 'talk.cut.partial.mp4'), 'utf8')).toBe("the owner's own file")
    expect(claim.partialPath('mp4')).toBe(join(dir, 'talk.cut-2.partial.mp4'))
    expect(readdirSync(dir)).toEqual(['talk.cut.partial.mp4'])
  })

  it('never deletes a cut list that another program put in place of the one it claimed', () => {
    const dir = tempDir()
    const claim = realOutputFolder(dir).claim('talk', 'cut', ['mp4'])
    rmSync(join(dir, 'talk.cut.json'))
    writeFileSync(join(dir, 'talk.cut.json'), 'made by another program')

    claim.abandon()

    expect(readFileSync(join(dir, 'talk.cut.json'), 'utf8')).toBe('made by another program')
  })

  it('does nothing when asked to abandon a claim that was already committed', () => {
    const dir = tempDir()
    const claim = realOutputFolder(dir).claim('talk', 'cut', ['mp4'])
    writeFileSync(claim.partialPath('mp4'), 'finished video')
    claim.commit({ source: '/a.mp4', style: 'normal', noiseDb: -35, sourceSeconds: 4, outputSeconds: 2, parts: [{ start: 0, end: 2 }] })

    claim.abandon()

    expect(readdirSync(dir).sort()).toEqual(['talk.cut.json', 'talk.cut.mp4'])
    expect(existsSync(join(dir, 'talk.cut.mp4'))).toBe(true)
  })

  it('commits a step that makes no video: only its .json is written', () => {
    const dir = tempDir()
    const claim = realOutputFolder(dir).claim('talk', 'note')

    const files = claim.commit({ words: 3 })

    expect(readdirSync(dir)).toEqual(['talk.note.json'])
    expect(files.jsonPath).toBe(join(dir, 'talk.note.json'))
    expect(JSON.parse(readFileSync(files.jsonPath, 'utf8'))).toEqual({ words: 3 })
  })
})

describe('realOutputFolder: writing text artifacts', () => {
  const tempDir = useTempDirs('output-folder-text-')

  it('writes text as the partial file, which becomes the final file on commit', () => {
    const dir = tempDir()
    const claim = realOutputFolder(dir).claim('talk', 'captioned', ['mp4', 'srt'])

    claim.writeText('srt', '1\nhello\n')

    expect(readFileSync(join(dir, 'talk.captioned.partial.srt'), 'utf8')).toBe('1\nhello\n')
    claim.commit({})
    expect(readFileSync(join(dir, 'talk.captioned.srt'), 'utf8')).toBe('1\nhello\n')
    expect(existsSync(join(dir, 'talk.captioned.partial.srt'))).toBe(false)
  })
})

describe('realOutputFolder: naming the data file', () => {
  const tempDir = useTempDirs('output-folder-data-')

  it('saves the data under <name>.words.json when the step asks for that data extension', () => {
    const dir = tempDir()
    const claim = realOutputFolder(dir).claim('talk', 'captioned', ['mp4'], 'words.json')

    const files = claim.commit({ words: [] })

    expect(files.jsonPath).toBe(join(dir, 'talk.captioned.words.json'))
    expect(readdirSync(dir)).toEqual(['talk.captioned.words.json'])
  })
})


describe('realOutputFolder: filling an artifact from a finished file', () => {
  const tempDir = useTempDirs('output-folder-link-')

  it('makes the partial artifact the same file as the source, and it becomes final on commit with the source kept', () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.captioned.mp4'), 'the captioned video')
    const claim = realOutputFolder(dir).claim('talk', 'edited', ['mp4'])

    claim.linkOrCopy('mp4', join(dir, 'talk.captioned.mp4'))
    claim.commit({ source: 'talk' })

    expect(readFileSync(join(dir, 'talk.edited.mp4'), 'utf8')).toBe('the captioned video')
    expect(readFileSync(join(dir, 'talk.captioned.mp4'), 'utf8')).toBe('the captioned video')
  })

  it.each(['EXDEV', 'EPERM'])('makes a separate copy when linking fails with %s', (code) => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.captioned.mp4'), 'the captioned video')
    const noLinks = (): never => { throw Object.assign(new Error(code), { code }) }
    const claim = realOutputFolder(dir, noLinks).claim('talk', 'edited', ['mp4'])

    claim.linkOrCopy('mp4', join(dir, 'talk.captioned.mp4'))
    claim.commit({ source: 'talk' })

    expect(readFileSync(join(dir, 'talk.edited.mp4'), 'utf8')).toBe('the captioned video')
    expect(statSync(join(dir, 'talk.edited.mp4')).ino).not.toBe(statSync(join(dir, 'talk.captioned.mp4')).ino)
  })

  it('never overwrites a file already at the copy target', () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'talk.captioned.mp4'), 'the captioned video')
    const noLinks = (): never => { throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' }) }
    const claim = realOutputFolder(dir, noLinks).claim('talk', 'edited', ['mp4'])
    writeFileSync(join(dir, 'talk.edited.partial.mp4'), 'someone else')

    expect(() => claim.linkOrCopy('mp4', join(dir, 'talk.captioned.mp4'))).toThrow(/EEXIST/)
    expect(readFileSync(join(dir, 'talk.edited.partial.mp4'), 'utf8')).toBe('someone else')
  })
})

describe('realOutputFolder.produce', () => {
  const tempDir = useTempDirs('output-folder-produce-')

  it('claims a name, lets the work fill the partial files, commits, and hands back the data and every final path', async () => {
    const dir = tempDir()

    const produced = await realOutputFolder(dir).produce({ base: 'talk', step: 'captioned', artifacts: ['mp4', 'srt'], dataExtension: 'words.json' }, async (partials) => {
      writeFileSync(partials.partialPath('mp4'), 'video')
      partials.writeText('srt', 'subtitles')
      return { words: 2 }
    })

    expect(produced).toEqual({
      data: { words: 2 }, dataPath: join(dir, 'talk.captioned.words.json'),
      files: { mp4: join(dir, 'talk.captioned.mp4'), srt: join(dir, 'talk.captioned.srt') },
    })
    expect(readdirSync(dir).sort()).toEqual(['talk.captioned.mp4', 'talk.captioned.srt', 'talk.captioned.words.json'])
  })
})

describe('realOutputFolder.produce when the work fails', () => {
  const tempDir = useTempDirs('output-folder-produce-fail-')

  it('gives the name back (its data file and any half-made partial) and passes the error on', async () => {
    const dir = tempDir()

    const failure = realOutputFolder(dir).produce({ base: 'talk', step: 'cut', artifacts: ['mp4'] }, async (partials) => {
      writeFileSync(partials.partialPath('mp4'), 'half a video')
      throw new Error('ffmpeg failed')
    })

    await expect(failure).rejects.toThrow('ffmpeg failed')
    expect(readdirSync(dir)).toEqual([])
  })
})

describe('realOutputFolder.produce when a declared artifact was never made', () => {
  const tempDir = useTempDirs('output-folder-produce-missing-')

  it('refuses to commit a finished-looking output without it: the name is given back and the error names the missing file', async () => {
    const dir = tempDir()

    const failure = realOutputFolder(dir).produce({ base: 'talk', step: 'captioned', artifacts: ['mp4', 'srt'] }, async (partials) => {
      writeFileSync(partials.partialPath('mp4'), 'video')
      return {}
    })

    await expect(failure).rejects.toThrow('without making its .srt')
    expect(readdirSync(dir)).toEqual([])
  })
})

describe('realOutputFolder.withWorkFolder', () => {
  const tempDir = useTempDirs('output-folder-work-')

  it('hands the job a private folder for its work files and removes it when the job finishes or fails', async () => {
    const output = realOutputFolder(tempDir())
    let finished = ''
    let failed = ''

    const answer = await output.withWorkFolder(async (work) => { finished = work.writeText('captions.ass', 'ass'); return readFileSync(finished, 'utf8') })
    const failure = output.withWorkFolder(async (work) => { failed = work.writeText('captions.ass', 'ass'); throw new Error('burn failed') })

    await expect(failure).rejects.toThrow('burn failed')
    expect(answer).toBe('ass')
    expect([existsSync(finished), existsSync(failed), finished === failed]).toEqual([false, false, false])
  })
})
