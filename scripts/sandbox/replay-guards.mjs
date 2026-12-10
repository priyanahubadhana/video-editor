// Replays the test guard over a branch's diff, as if every changed test file had been
// written in one Write call. Use at merge time when the hooks were not live (for example
// a session that did not start at the repo root, or a helper outside Claude Code).
// Usage: node scripts/sandbox/replay-guards.mjs <base> <head>   (from the repo root)
import { spawnSync, execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const [base, head] = process.argv.slice(2)
if (!base || !head) {
  console.error('usage: replay-guards.mjs <base> <head>')
  process.exit(1)
}
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64e6 })
const show = (ref, f) => {
  try {
    return execFileSync('git', ['show', `${ref}:${f}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return ''
  }
}
const files = git('diff', '--name-only', `${base}...${head}`).split('\n').filter(Boolean)
const dir = mkdtempSync(join(tmpdir(), 'replay-'))
let bad = 0
for (const f of files) {
  const before = show(base, f)
  const after = show(head, f)
  // The guard reads "before" from disk for Write; give it the base version under a test-like name.
  const path = join(dir, f)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, before)
  const r = spawnSync('node', ['.claude/hooks/guard-tests.mjs'], {
    input: JSON.stringify({ tool_name: 'Write', tool_input: { file_path: path, content: after } }),
    encoding: 'utf8',
  })
  if (r.status === 2) {
    bad++
    console.log(`BLOCK  ${f}\n       ${r.stderr.trim().split('\n')[0]}`)
  }
}
console.log(`${files.length} files checked, ${bad} would have been blocked`)
process.exit(bad ? 2 : 0)
