// Compares the tests of two refs: every `it(`/`test(` name and every `expect` statement, over ALL test files,
// so moving a test to another file is fine but dropping one, or dropping an assertion, is reported.
// Usage: node scripts/compare-tests.mjs <base> <head>   (from the repo root). Exit 0 = nothing lost, 2 = something vanished.
import { execFileSync } from 'node:child_process'

const [base, head] = process.argv.slice(2)
if (!base || !head) {
  console.error('usage: compare-tests.mjs <base> <head>')
  process.exit(1)
}
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64e6 })
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/

/** Index just past the `)` that closes the `(` at `open` (strings and template literals skipped). */
function closeParen(text, open) {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    const c = text[i]
    if (c === "'" || c === '"' || c === '`') {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++
    } else if (c === '(') depth++
    else if (c === ')' && --depth === 0) return i + 1
  }
  return text.length
}

/** Each expect statement in `body`: `expect(...)` plus any chained `.toX(...)`, `.not`, `.resolves`, whitespace squeezed. */
function expects(body) {
  const found = []
  for (const m of body.matchAll(/\bexpect(?:\.\w+)?\(/g)) {
    let end = closeParen(body, m.index + m[0].length - 1)
    for (;;) {
      const chain = /^\s*\.\w+/.exec(body.slice(end))
      if (!chain) break
      end += chain[0].length
      if (body[end] === '(') end = closeParen(body, end)
    }
    found.push(body.slice(m.index, end).replace(/\s+/g, ' ').trim())
  }
  return found
}

/** [{ name, expects }] for one file's text. A test's body runs to the next test's start. */
function testsIn(text) {
  const starts = []
  for (const m of text.matchAll(/\b(?:it|test)((?:\.\w+)*)\(/g)) {
    let at = m.index + m[0].length
    if (m[1].split('.').includes('each')) {
      const rest = /\)\s*\(\s*/.exec(text.slice(closeParen(text, at - 1) - 1))
      if (!rest) continue
      at = closeParen(text, at - 1) - 1 + rest.index + rest[0].length
    }
    const quote = text[at]
    if (quote !== "'" && quote !== '"' && quote !== '`') continue
    let end = at + 1
    while (end < text.length && text[end] !== quote) end += text[end] === '\\' ? 2 : 1
    starts.push({ name: text.slice(at + 1, end), from: end })
  }
  return starts.map((s, i) => ({ name: s.name, expects: expects(text.slice(s.from, starts[i + 1]?.from ?? text.length)) }))
}

function collect(ref) {
  const files = git('ls-tree', '-r', '--name-only', ref).split('\n').filter((f) => TEST_FILE.test(f))
  const names = new Map()
  const lines = new Map()
  for (const file of files) {
    for (const test of testsIn(git('show', `${ref}:${file}`))) {
      names.set(test.name, (names.get(test.name) ?? 0) + 1)
      for (const line of test.expects) lines.set(line, (lines.get(line) ?? 0) + 1)
    }
  }
  return { names, lines, files: files.length }
}

const before = collect(base)
const after = collect(head)
const lost = (a, b) => [...a].filter(([key, n]) => (b.get(key) ?? 0) < n).map(([key, n]) => `${key}${n > 1 ? ` (x${n}, now x${b.get(key) ?? 0})` : ''}`)
const goneNames = lost(before.names, after.names)
const goneLines = lost(before.lines, after.lines)

console.log(`${base}: ${before.files} test files, ${[...before.names.values()].reduce((a, b) => a + b, 0)} tests, ${[...before.lines.values()].reduce((a, b) => a + b, 0)} expects`)
console.log(`${head}: ${after.files} test files, ${[...after.names.values()].reduce((a, b) => a + b, 0)} tests, ${[...after.lines.values()].reduce((a, b) => a + b, 0)} expects`)
for (const name of goneNames) console.log(`TEST GONE    ${name}`)
for (const line of goneLines) console.log(`EXPECT GONE  ${line}`)
if (goneNames.length + goneLines.length > 0) process.exit(2)
console.log('Nothing vanished: every test name and every expect line of the base is still present.')
