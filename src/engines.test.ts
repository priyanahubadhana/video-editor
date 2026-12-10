import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('package.json engines', () => {
  it('asks for a Node that can run .ts files directly (22.18 or newer)', () => {
    const pkg: unknown = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8'))
    const range = (pkg as { engines?: { node?: string } }).engines?.node ?? ''

    const match = /^>=(\d+)\.(\d+)/.exec(range)
    const [major, minor] = [Number(match?.[1]), Number(match?.[2])]
    expect(major > 22 || (major === 22 && minor >= 18), `engines.node is "${range}"`).toBe(true)
  })
})
