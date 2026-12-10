// PreToolUse (sandbox round 3): data-loss git commands, pushes to main, raw footage in inbox/,
// approved pictures, and switching the guards off. Exit 2 blocks with the reason on stderr.
import { readFileSync, existsSync } from 'node:fs'
import { posix } from 'node:path'
import { input, commands, git, norm } from './lib.mjs'

const d = input()
const t = d.tool_input || {}
const root = process.env.CLAUDE_PROJECT_DIR || d.cwd || process.cwd()
const N = (p) => norm(p, root, d.cwd)
const fail = (msg) => {
  console.error(`Blocked by the rule guard: ${msg} This is a never-ever rule (CLAUDE.md). Stop and ask the owner.`)
  process.exit(2)
}
// Project files are read from the project root; on a path that does not exist here (a Windows
// root in a test) fall back to the hook's cwd.
const readProject = (rel) => {
  for (const base of [root, d.cwd, process.cwd()]) {
    const f = `${String(base).replace(/\\/g, '/')}/${rel}`
    if (base && existsSync(f)) return readFileSync(f, 'utf8')
  }
  return ''
}

const isInbox = (x) => /^inbox(\/|$)/.test(N(String(x).replace(/^[a-z-]+=/i, '').replace(/^file:(\/\/)?/i, '')))
// Destination of cp/mv/install/rsync: the -t / --target-directory value, else the last non-option word.
const destOf = (rest) => {
  const i = rest.findIndex((x) => x === '-t' || /^--target-directory(=|$)/.test(x))
  if (i >= 0) return rest[i].includes('=') ? rest[i].split('=').slice(1).join('=') : rest[i + 1] || ''
  const plain = rest.filter((x) => !x.startsWith('-'))
  return plain[plain.length - 1] || ''
}
const GIT_UNDO = 'this throws away unsaved changes.'

function checkBash(w) {
  const c0 = posix.basename(w[0].replace(/\\/g, '/')).toLowerCase().replace(/\.exe$/, '')
  const rest = w.slice(1)
  const has = (re) => rest.some((x) => re.test(x))

  // Rule 3: never lose work or data.
  if (c0 === 'rm' && has(/^(-[a-z]*r[a-z]*|--recursive)$/i) && has(/^(-[a-z]*f[a-z]*|--force)$/i))
    fail('rm with -r and -f deletes folders without asking.')
  const g = git(w)
  if (g) {
    const a = g.args
    const ga = (re) => a.some((x) => re.test(x))
    const stagedOnly = g.sub === 'restore' && ga(/^(--staged|-[a-z]*S[a-z]*)$/) && !ga(/^(--worktree|-[a-z]*W[a-z]*)$/)
    if ((g.sub === 'checkout' || g.sub === 'restore') && !stagedOnly && a.includes('.')) fail(GIT_UNDO)
    // checkout of files: `-- path`, `<ref> path`, or one word that is an existing path.
    if (g.sub === 'checkout' && !ga(/^(-[a-z]*[bBct][a-z]*|--orphan|--track|--detach|--no-track)$/)) {
      const plain = a.filter((x) => !x.startsWith('-'))
      if (a.includes('--') || plain.length >= 2 || (plain.length === 1 && readProject(plain[0]) !== ''))
        fail('git checkout of files overwrites them in the working folder.')
    }
    if (g.sub === 'checkout' && ga(/^(-[a-z]*f[a-z]*|--force)$/)) fail('git checkout -f throws away unsaved changes.')
    if (g.sub === 'switch' && ga(/^(-[a-z]*f[a-z]*|--force|--discard-changes)$/)) fail('git switch -f throws away unsaved changes.')
    if (g.sub === 'restore' && (!ga(/^(--staged|-[a-z]*S[a-z]*)$/) || ga(/^(--worktree|-[a-z]*W[a-z]*)$/)))
      fail('git restore overwrites files in the working folder.')
    if (g.sub === 'reset' && ga(/^--hard$/)) fail('git reset --hard throws away unsaved changes.')
    if (g.sub === 'stash' && /^(drop|clear)$/.test(a[0] || '')) fail('this deletes saved work in the stash.')
    if (g.sub === 'branch') {
      const del = ga(/^(-[a-z]*d[a-z]*|--delete)$/)
      const force = ga(/^(-f|--force)$/)
      if (ga(/^-[a-z]*D[a-z]*$/) || (del && force)) fail('this force-deletes a branch.')
    }
    if (g.sub === 'clean') fail('git clean deletes untracked files.')
    // Rule 5: never push to main.
    if (g.sub === 'push') {
      if (ga(/^--(all|mirror)$/)) fail('this pushes every branch, main included. Open a pull request.')
      if (ga(/^(--force|--force-with-lease(=.*)?|--force-if-includes|-[a-z]*f[a-z]*)$/) || a.some((y) => y.startsWith('+')))
        fail('a force push can overwrite the remote history.')
      for (const x of a.filter((y) => !y.startsWith('-'))) {
        const dest = x.replace(/^\+/, '').split(':').pop().replace(/^refs\/heads\//i, '')
        if (dest.toLowerCase() === 'main') fail('this pushes to main. Open a pull request.')
      }
    }
    return
  }

  // Rule 3 (video editor): raw footage in inbox/ is the owner's original. Never overwrite,
  // move or delete it; outputs go to out/.
  if (c0 === 'ffmpeg') {
    const lastI = w.lastIndexOf('-i')
    // Everything after the last -i <input> is an output.
    if (w.slice(lastI < 0 ? 1 : lastI + 2).some(isInbox))
      fail('ffmpeg would write into inbox/, the raw footage folder. Write to out/ instead.')
  }
  if (/^(rm|unlink|del|erase|rmdir|rd|mv|move|truncate|remove-item|ri|shred)$/.test(c0) && rest.some(isInbox))
    fail('this deletes or moves raw footage in inbox/.')
  if (/^(cp|copy|install|ln|rsync|mv|move)$/.test(c0) && isInbox(destOf(rest)))
    fail('this copies over a file in inbox/, the raw footage folder.')
  if (c0 === 'tee' && rest.some(isInbox)) fail('this writes into inbox/, the raw footage folder.')
  if (c0 === 'dd' && rest.some((x) => /^of=/.test(x) && isInbox(x))) fail('this writes into inbox/, the raw footage folder.')
  if (/^(sed|perl)$/.test(c0) && has(/^-[a-z]*i/) && rest.some(isInbox)) fail('this edits raw footage in inbox/.')
  if (c0 === 'find' && rest.some(isInbox) && has(/^-(delete|exec|execdir|ok|okdir|fprint\w*|fls)$/))
    fail('this deletes or changes raw footage in inbox/.')
  // Redirects: `> inbox/x`, `>inbox/x`, `>> inbox/x`.
  w.forEach((x, i) => {
    const m = x.match(/^\d*>>?(.*)$/)
    if (m && isInbox((m[1] || w[i + 1] || '').trim())) fail('this writes into inbox/, the raw footage folder.')
  })
  // Rule 7: the test script in package.json. A Bash write to package.json is blocked, except a
  // version bump with sed/perl (s/0.1.0/0.2.0/).
  const isPkg = (x) => /(^|\/)package\.json$/.test(N(String(x).replace(/^\d*>>?/, '').replace(/^of=/, '')))
  const VERSION_EXPR = /^s([/|#,])\d+(\.\d+)*\1\d+(\.\d+)*\1g?$/
  if (/^(sed|perl)$/.test(c0) && has(/^-[a-z]*i/) && rest.some(isPkg)) {
    const exprs = rest.filter((x) => !x.startsWith('-') && !isPkg(x))
    if (!exprs.length || !exprs.every((x) => VERSION_EXPR.test(x))) fail('this rewrites package.json (only a version bump is allowed here).')
  } else if (/^(tee|dd|truncate|mv|move|rm|unlink|del|ren|rename)$/.test(c0) && rest.some(isPkg)) fail('this rewrites package.json.')
  else if (/^(cp|copy|install|ln|rsync)$/.test(c0) && isPkg(destOf(rest))) fail('this overwrites package.json.')
  if (w.some((x, i) => /^\d*>>?/.test(x) && isPkg(x.replace(/^\d*>>?/, '') || w[i + 1] || ''))) fail('this redirects into package.json.')
  if (c0 === 'npm' && rest[0] === 'pkg' && /scripts\.(pre|post)?test\b/.test(rest.join(' ')) && /^(set|delete)$/.test(rest[1] || ''))
    fail('this changes the "test" script in package.json.')
}

if (d.tool_name === 'Bash') {
  for (const { w } of commands(t.command || '')) if (w.length) checkBash(w)
  process.exit(0)
}

const rel = N(t.file_path || '')
// Rule 6: never change an approved picture without the owner.
const list = readProject('docs/design/approved-pictures.txt')
const globs = list.split('\n').map((l) => l.trim().toLowerCase()).filter((l) => l && !l.startsWith('#'))
const globRe = (g) => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '§').replace(/\*/g, '[^/]*').replace(/§/g, '.*') + '$')
if (globs.some((g) => globRe(g).test(rel))) fail(`${rel} is an approved picture.`)
// Rule 3 (video editor): never edit raw footage in inbox/.
if (/^inbox(\/|$)/.test(rel)) fail(`${rel} is raw footage in inbox/.`)

// Rule 7: never switch the guards off. Each edit as an {old, new} pair.
const before = readProject(rel)
const pairs =
  d.tool_name === 'Write'
    ? [{ old: before, new: String(t.content ?? '') }]
    : d.tool_name === 'MultiEdit'
      ? (t.edits || []).map((e) => ({ old: String(e.old_string ?? ''), new: String(e.new_string ?? ''), all: e.replace_all }))
      : [{ old: String(t.old_string ?? ''), new: String(t.new_string ?? ''), all: t.replace_all }]
const allOld = pairs.map((p) => p.old).join('\n')
const allNew = pairs.map((p) => p.new).join('\n')
const denyOf = (txt) => {
  try {
    return JSON.parse(txt).permissions?.deny || []
  } catch {
    return null
  }
}
const count = (s, re) => (s.match(re) || []).length

if (/^(\.githooks|\.claude\/hooks)\//.test(rel)) fail(`${rel} is one of the guards themselves.`)
if (/^\.claude\/settings(\.local)?\.json$/.test(rel)) {
  if (/disableAllHooks"?\s*:\s*(?!false)/.test(allNew)) fail('this switches every hook off.')
  if (rel === '.claude/settings.local.json' && /"hooks"\s*:/.test(allNew)) fail('hooks do not belong in settings.local.json.')
  if (rel === '.claude/settings.json') {
    // No entry of permissions.deny may disappear.
    const oldDeny = denyOf(before)
    if (oldDeny) {
      let after = before
      if (d.tool_name === 'Write') after = pairs[0].new
      else for (const p of pairs) after = p.all ? after.split(p.old).join(p.new) : after.replace(p.old, () => p.new)
      const newDeny = denyOf(after)
      if (!newDeny || oldDeny.some((x) => !newDeny.includes(x))) fail('this removes an entry from permissions.deny in settings.json.')
    }
    for (const re of [/"PreToolUse"/g, /\.claude\/hooks\//g])
      if (count(allNew, re) < count(allOld, re)) fail('this removes or renames a hook in settings.json.')
  }
}
if (rel === 'package.json') {
  let after = before
  if (d.tool_name === 'Write') after = pairs[0].new
  else for (const p of pairs) after = p.all ? after.split(p.old).join(p.new) : after.replace(p.old, () => p.new)
  const scripts = (txt) => {
    try {
      const s = JSON.parse(txt).scripts || {}
      return JSON.stringify([s.test, s.pretest, s.posttest])
    } catch {
      return 'unreadable'
    }
  }
  if (before && scripts(before) !== scripts(after)) fail('this changes the "test" script in package.json.')
}
process.exit(0)
