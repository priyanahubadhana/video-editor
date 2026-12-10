import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { UserError } from '../domain/user-error.ts'
import { useTempDirs } from '../testing/run-cli.ts'
import { readUserFile } from './user-file.ts'

describe('readUserFile', () => {
  const tempDir = useTempDirs('user-file-')

  it('returns the text of the file', () => {
    const file = join(tempDir(), 'words.txt')
    writeFileSync(file, 'Claude\nPydantic\n')

    expect(readUserFile(file, '--words')).toBe('Claude\nPydantic\n')
  })

  it('fails with a plain sentence (exit 1) naming the flag and the file when it is missing, a folder, or too big', () => {
    const dir = tempDir()
    mkdirSync(join(dir, 'folder'))
    writeFileSync(join(dir, 'big.txt'), 'x'.repeat(1_000_001))
    const messages = [join(dir, 'nope.txt'), join(dir, 'folder'), join(dir, 'big.txt')].map((file) => {
      try { readUserFile(file, '--fix') } catch (error) { return error instanceof UserError ? [error.exitCode, error.message] : String(error) }
      return 'no error'
    })

    expect(messages).toEqual([
      [1, `--fix: I cannot read ${join(dir, 'nope.txt')}. Check the path.`],
      [1, `--fix: I cannot read ${join(dir, 'folder')}. Check the path.`],
      [1, `--fix: ${join(dir, 'big.txt')} is too big for a list of words (over 1 MB).`],
    ])
  })

  it('names the kind of file in the too-big sentence when the caller says what it is', () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'big.json'), 'x'.repeat(1_000_001))

    expect(() => readUserFile(join(dir, 'big.json'), '--cut-list', 'cut list')).toThrow(`--cut-list: ${join(dir, 'big.json')} is too big for a cut list (over 1 MB).`)
  })

  it('fails with a plain sentence (exit 1) for /dev/zero, which has no end, instead of reading it', () => {
    expect(() => readUserFile('/dev/zero', '--fix')).toThrow(new UserError('--fix: I cannot read /dev/zero. Check the path.', 1))
  })

  it('fails with a plain sentence (exit 1) for a named pipe, which would wait forever for a writer', () => {
    const pipe = join(tempDir(), 'fixes.pipe')
    execFileSync('mkfifo', [pipe])

    expect(() => readUserFile(pipe, '--fix')).toThrow(new UserError(`--fix: I cannot read ${pipe}. Check the path.`, 1))
  })
})
