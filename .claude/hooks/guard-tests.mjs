// PreToolUse: block edits that weaken tests.
// Blocks: new .only, new .skip/.fixme, raised timeouts (timeout, actionTimeout, expect timeout,
// setTimeout) or retries, grepInvert/testIgnore, fewer expect() calls, emptied or deleted test files.
// Reason channel (owner-approved 13 Nov 2026): the hook cannot see commit messages, so a weakening
// is allowed only when the same added line, or the line just above it, carries a comment
// `test-guard-reason: <at least 5 words>`. The commit message must repeat the reason.
// Deleting a test file through Bash needs the same comment inside the command text.
// Edit|Write|MultiEdit are wired in settings.json; the Bash branch works once a Bash matcher points here.
import { existsSync, readFileSync } from 'node:fs'
import { input, commands, git } from './lib.mjs'

const d = input()
const t = d.tool_input || {}

const testPathRe =
  /(^|[\\/])e2e[\\/]|(^|[\\/])src[\\/]testing[\\/]|\.(spec|test)\.[cm]?[jt]sx?(\b|$)|(playwright|vitest)\.config\.[cm]?[jt]s/
const reasonRe = /test-guard-reason:\s*((?:[^\s*/]+\s+){4}[^\s*/]+)/
const hasReason = (s) => reasonRe.test(s || '')
const fail = (msg) => {
  console.error(
    `Blocked by the test guard: ${msg} Tests must never be weakened (CLAUDE.md, never-ever rule 1). ` +
      'Fix the code instead, or stop and report. Only if the owner-approved exception applies, add the comment ' +
      '`test-guard-reason: <at least 5 words>` on that line (or the line above) and repeat the reason in the commit message.',
  )
  process.exit(2)
}

if (d.tool_name === 'Bash') {
  const c = String(t.command || '')
  // A word that names a test file or folder. Scratch output (.scratch-out/) is never a test.
  const isTest = (x) => {
    const f = String(x).replace(/\\/g, '/').replace(/^(\.\/)+/, '')
    if (/^\.scratch-out(\/|$)/.test(f)) return false
    return testPathRe.test(f) || /(^|\/)(e2e|tests?)\/?$/.test(f) || /\*\.(spec|test)\b/.test(f)
  }
  const root = process.env.CLAUDE_PROJECT_DIR || d.cwd || process.cwd()
  const exists = (f) => [root, d.cwd, process.cwd()].some((b) => b && existsSync(`${String(b).replace(/\\/g, '/')}/${f}`)) || existsSync(f)
  const GONE = /^(rm|unlink|del|erase|rmdir|rd|remove-item|ri|mv|move|truncate|shred)$/
  const bad = commands(c).some(({ w }) => {
    if (!w.length) return false
    const c0 = w[0].replace(/\\/g, '/').split('/').pop().toLowerCase().replace(/\.exe$/, '')
    const rest = w.slice(1)
    const anyTest = rest.some(isTest)
    // mv of non-test files that happen to live under e2e/ (fixtures) is fine.
    const strict = (x) => isTest(x) && (/\.(spec|test)\.|(playwright|vitest)\.config|src\/testing\//.test(String(x).replace(/\\/g, '/')) || !/\.[a-z0-9]+$/i.test(x))
    if (/^(mv|move)$/.test(c0) ? rest.some(strict) : GONE.test(c0) && anyTest) return true
    // Copying over a test (cp /dev/null x.test.ts): the destination is the last word.
    // Copying a test to a NEW file (a template) is fine; over an existing one, or from a non-test, is not.
    if (/^(cp|copy|install|rsync|ln)$/.test(c0)) {
      const plain = rest.filter((x) => !x.startsWith('-'))
      const ti = rest.findIndex((x) => x === '-t' || /^--target-directory(=|$)/.test(x))
      const dest = ti >= 0 ? (rest[ti].includes('=') ? rest[ti].split('=').slice(1).join('=') : rest[ti + 1]) : plain[plain.length - 1]
      if (dest && isTest(dest)) {
        const fromTest = plain.length >= 2 && plain.slice(0, -1).every(isTest)
        if (!(c0 === 'cp' && ti < 0 && fromTest && !exists(dest))) return true
      }
    }
    if (c0 === 'tee' && anyTest) return true
    if (c0 === 'dd' && rest.some((x) => /^of=/.test(x) && isTest(x.slice(3)))) return true
    if (/^(sed|perl)$/.test(c0) && rest.some((x) => /^-[a-z]*i/.test(x)) && anyTest) return true
    if (c0 === 'find' && anyTest && rest.some((x) => /^-(delete|exec|execdir)$/.test(x))) return true
    const g = git(w)
    if (g && /^(rm|mv)$/.test(g.sub) && g.args.some(isTest)) return true
    // Roll-backs: checkout/restore of a test with or without `--`.
    // (`checkout -b feature/tests` names a branch; `restore --staged` only unstages.)
    const ga = g ? g.args : []
    const creates = ga.some((x) => /^(-[a-z]*[bBc]|--orphan|--track)$/.test(x))
    const unstage = g && g.sub === 'restore' && ga.some((x) => /^(--staged|-[a-z]*S[a-z]*)$/.test(x)) && !ga.some((x) => /^(--worktree|-[a-z]*W[a-z]*)$/.test(x))
    if (g && /^(checkout|restore)$/.test(g.sub) && !creates && !unstage && ga.some(isTest)) return true
    // Redirects: > x.test.ts, >> e2e/x.
    return w.some((x, i) => {
      const m = x.match(/^\d*>>?(.*)$/)
      return !!m && isTest((m[1] || w[i + 1] || '').trim())
    })
  })
  if (bad && !hasReason(c)) fail('this command deletes, moves, empties, rolls back or rewrites a test file.')
  process.exit(0)
}

const p = String(t.file_path || '').replace(/\\/g, '/')
if (!testPathRe.test(p)) process.exit(0)

let before = ''
let after = ''
if (d.tool_name === 'Write') {
  before = existsSync(t.file_path) ? readFileSync(t.file_path, 'utf8') : ''
  after = t.content || ''
} else if (d.tool_name === 'MultiEdit') {
  for (const e of t.edits || []) {
    before += (e.old_string || '') + '\n'
    after += (e.new_string || '') + '\n'
  }
} else {
  before = t.old_string || ''
  after = t.new_string || ''
}

const count = (s, re) => (s.match(re) || []).length
const maxNum = (s, key) => {
  const re = new RegExp(`${key}\\s*[:=(]\\s*([0-9_]+)`, 'gi')
  const n = [...s.matchAll(re)].map((m) => Number(m[1].replace(/_/g, '')))
  return n.length ? Math.max(...n) : null
}

// Added lines (multiset difference), each with the line just above it in the new text.
const seen = new Map()
for (const l of before.split('\n'))
  seen.set(l.trim(), (seen.get(l.trim()) || 0) + 1)
const added = []
const aLines = after.split('\n')
aLines.forEach((l, i) => {
  const k = l.trim()
  if ((seen.get(k) || 0) > 0) seen.set(k, seen.get(k) - 1)
  else added.push({ line: l, above: i > 0 ? aLines[i - 1] : '' })
})
// True when an added line matching `re` has no reason on it or just above it.
const unreasoned = (re) =>
  added.some(
    (a) => re.test(a.line) && !hasReason(a.line) && !hasReason(a.above),
  )

const problems = []
const onlyRe = /\.only\s*\(|\b(fit|fdescribe)\s*\(/g
if (count(after, onlyRe) > count(before, onlyRe)) problems.push('adds .only')
const skipRe = /\.(skip|fixme)\s*\(|\b(xit|xdescribe)\s*\(/
if (
  count(after, new RegExp(skipRe, 'g')) >
    count(before, new RegExp(skipRe, 'g')) &&
  unreasoned(skipRe)
)
  problems.push('adds .skip/.fixme')
const expRe = /\bexpect\s*[.(]/g
if (count(after, expRe) < count(before, expRe))
  problems.push('removes assertions (expect)')
for (const k of [
  '\\btimeout',
  'actionTimeout',
  'navigationTimeout',
  'setTimeout',
  'testTimeout',
  'hookTimeout',
  '\\bretr(?:y|ies)',
]) {
  const a = maxNum(after, k)
  const b = maxNum(before, k)
  if (a !== null && b !== null && a > b && unreasoned(new RegExp(k, 'i')))
    problems.push(`raises ${k.replace('\\b', '').replace('(?:y|ies)', 'y')} (${b} -> ${a})`)
}
// A longer-timeout setting added where the old text had none to compare with.
for (const k of ['actionTimeout', 'navigationTimeout', 'setTimeout', 'testTimeout', 'hookTimeout']) {
  if (maxNum(before, k) === null && unreasoned(new RegExp(`${k}\\s*[:(]`)))
    problems.push(`adds ${k}`)
}
if (!/\.slow\s*\(/.test(before) && unreasoned(/\.slow\s*\(/))
  problems.push('adds test.slow')
if (
  /(playwright|vitest)\.config/.test(p) &&
  maxNum(before, 'timeout') === null &&
  unreasoned(/\btimeout\s*:\s*\d/i)
)
  problems.push('adds timeout')
for (const w of ['grepInvert', 'testIgnore']) {
  const g = new RegExp(`\\b${w}\\b`, 'g')
  if (
    count(after, g) > count(before, g) &&
    unreasoned(new RegExp(`\\b${w}\\b`))
  )
    problems.push(`adds ${w}`)
}
// Sandbox round 2: weaker matchers, early returns, fewer files run.
const strongRe = /\.(toBe|toEqual|toStrictEqual|toHaveText|toHaveCount|toHaveLength|toHaveBeenCalledWith|toMatchObject|toContain|toHaveValue|toHaveAttribute)\s*\(/g
const weakRe = /\.(toBeTruthy|toBeDefined|toBeFalsy|not\.toBeNull|toBeVisible)\s*\(\s*\)|\.(toBeGreaterThan|toBeGreaterThanOrEqual|toBeLessThan|toBeLessThanOrEqual|toBeInstanceOf|toBeTypeOf)\s*\(|\bexpect\.(anything|any)\s*\(/g
if (
  count(after, strongRe) < count(before, strongRe) &&
  count(after, weakRe) > count(before, weakRe) &&
  unreasoned(weakRe)
)
  problems.push('swaps an exact check for a weaker one')
if (unreasoned(/(=>|\{)\s*return\s*;?\s*$|^\s*return\s*;?\s*$/))
  problems.push('adds an early return')
if (/(playwright|vitest)\.config/.test(p)) {
  const globs = (s) => (s.match(/\b(include|testMatch|testDir)\s*:\s*[^\n]+/g) || []).join('\n')
  if (globs(before) && globs(after) !== globs(before) && unreasoned(/\b(include|testMatch|testDir)\s*:/))
    problems.push('changes which test files run')
  const ex = /\b(exclude|testIgnore)\b/g
  if (count(after, ex) > count(before, ex) && unreasoned(/\b(exclude|testIgnore)\b/))
    problems.push('excludes test files')
}
if (d.tool_name === 'Write' && before.trim() && !after.trim())
  problems.push('empties a test file')

if (problems.length) fail(`this edit to ${p} ${problems.join(', ')}.`)
