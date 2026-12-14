// PreToolUse (Bash, Edit, Write, MultiEdit): the video editor's own rule 3. Raw footage in inbox/
// is the owner's original: never overwrite, move or delete it; outputs go to out/.
// The my-workflow plugin carries every other guard; this is the one project piece it leaves out
// (my-workflow README, "What stays in each project"). Lifted unchanged from the video editor's
// rule guard (branch workflow-setup, .claude/hooks/guard-rules.mjs). Exit 2 blocks.
import { posix } from 'node:path'
import { input, commands, norm } from './lib.mjs'

const d = input()
const t = d.tool_input || {}
const root = process.env.CLAUDE_PROJECT_DIR || d.cwd || process.cwd()
const N = (p) => norm(p, root, d.cwd)
const fail = (msg) => {
  console.error(`Blocked by the inbox guard: ${msg} This is a never-ever rule (CLAUDE.md rule 3). Stop and ask the owner.`)
  process.exit(2)
}

const isInbox = (x) => /^inbox(\/|$)/.test(N(String(x).replace(/^[a-z-]+=/i, '').replace(/^file:(\/\/)?/i, '')))
// Destination of cp/mv/install/rsync: the -t / --target-directory value, else the last non-option word.
const destOf = (rest) => {
  const i = rest.findIndex((x) => x === '-t' || /^--target-directory(=|$)/.test(x))
  if (i >= 0) return rest[i].includes('=') ? rest[i].split('=').slice(1).join('=') : rest[i + 1] || ''
  const plain = rest.filter((x) => !x.startsWith('-'))
  return plain[plain.length - 1] || ''
}

function checkBash(w) {
  const c0 = posix.basename(w[0].replace(/\\/g, '/')).toLowerCase().replace(/\.exe$/, '')
  const rest = w.slice(1)
  const has = (re) => rest.some((x) => re.test(x))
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
}

if (d.tool_name === 'Bash') {
  for (const { w } of commands(t.command || '')) if (w.length) checkBash(w)
  process.exit(0)
}
const rel = N(t.file_path || '')
if (/^inbox(\/|$)/.test(rel)) fail(`${rel} is raw footage in inbox/.`)
process.exit(0)
