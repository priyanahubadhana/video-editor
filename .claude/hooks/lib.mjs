// Shared helpers for project hooks: read the hook JSON, split shell commands into words,
// and turn any path (Windows or POSIX, absolute or relative) into one comparable form.
import { readFileSync } from 'node:fs'
import { posix } from 'node:path'

export function input() {
  try {
    return JSON.parse(readFileSync(0, 'utf8') || '{}')
  } catch {
    return {}
  }
}

// Quote-aware word split. Backslashes stay (Windows paths); quotes are dropped.
export function words(s) {
  const out = []
  let cur = ''
  let q = ''
  let has = false
  for (const ch of String(s)) {
    if (q) {
      if (ch === q) q = ''
      else cur += ch
    } else if (ch === '"' || ch === "'") {
      q = ch
      has = true
    } else if (/\s/.test(ch)) {
      if (cur || has) out.push(cur)
      cur = ''
      has = false
    } else cur += ch
  }
  if (cur || has) out.push(cur)
  return out
}

// Split a command line on ; & | newline ( ) outside quotes.
function pieces(cmd) {
  const out = []
  let cur = ''
  let q = ''
  for (const ch of String(cmd)) {
    if (q) {
      if (ch === q) q = ''
      cur += ch
    } else if (ch === '"' || ch === "'") {
      q = ch
      cur += ch
    } else if (/[;&|\n()]/.test(ch)) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out.map((p) => p.trim()).filter(Boolean)
}

const SHELLS = /^(bash|sh|zsh|dash|ksh|cmd|powershell|pwsh)(\.exe)?$/i
const PREFIX = /^(sudo|command|exec|nohup|time|env|nice|xargs)$/i

// Every simple command in a command line as an array of words, with leading VAR=value
// assignments and sudo/env-style prefixes removed (kept in `env`). `bash -c "..."` and
// `eval "..."` are opened up and their inner commands are included too.
export function commands(cmd, depth = 0) {
  const out = []
  for (const piece of pieces(cmd)) {
    let w = words(piece)
    const env = []
    while (w.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0]) || PREFIX.test(w[0]))) {
      if (/=/.test(w[0])) env.push(w[0])
      w = w.slice(1)
    }
    if (!w.length) {
      if (env.length) out.push({ w: [], env })
      continue
    }
    out.push({ w, env })
    if (depth < 4) {
      const base = posix.basename(w[0].replace(/\\/g, '/'))
      if (SHELLS.test(base)) {
        const i = w.findIndex((x) => /^(-[a-z]*c|\/c|-command)$/i.test(x))
        if (i >= 0 && w[i + 1]) out.push(...commands(w.slice(i + 1).join(' '), depth + 1))
      } else if (base === 'eval') out.push(...commands(w.slice(1).join(' '), depth + 1))
    }
  }
  return out
}

// The git subcommand and its arguments, or null when the command is not git.
// Skips git's own options (-C dir, -c k=v, --git-dir=..). `pre` lists the -c/--config-env values.
export function git(w) {
  if (!w.length || !/^git(\.exe)?$/i.test(posix.basename(w[0].replace(/\\/g, '/')))) return null
  const pre = []
  let i = 1
  while (i < w.length && w[i].startsWith('-')) {
    if (/^-[Cc]$/.test(w[i]) || /^--(git-dir|work-tree|namespace|exec-path|config-env)$/.test(w[i])) {
      pre.push(w[i + 1] || '')
      i += 2
    } else {
      if (/^-c./.test(w[i]) || /^--config-env=/.test(w[i])) pre.push(w[i].replace(/^(-c|--config-env=)/, ''))
      i++
    }
  }
  return { sub: (w[i] || '').toLowerCase(), args: w.slice(i + 1), pre, all: w }
}

// A path as one comparable string: forward slashes, lower case, no ./ or .., relative to
// the project root (and to cwd for relative paths). Paths outside the project keep their absolute form.
export function norm(p, root, cwd) {
  const f = (x) => String(x).replace(/\\/g, '/').toLowerCase()
  const r = f(root).replace(/\/+$/, '')
  let s = f(p).replace(/^["']|["']$/g, '')
  const isAbs = /^([a-z]:)?\//.test(s)
  if (!isAbs) {
    const c = cwd ? f(cwd).replace(/\/+$/, '') : r
    s = c.startsWith(r) ? `${c}/${s}` : `${r}/${s}`
  }
  s = posix.normalize(s)
  return s === r ? '' : s.startsWith(r + '/') ? s.slice(r.length + 1) : s
}
