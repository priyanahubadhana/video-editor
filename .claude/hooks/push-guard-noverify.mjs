// PreToolUse (Bash): block ways around the push guard, and commands that delete or replace it.
// Read-only mentions pass: cp/cat of a guard file, `git config --get`, words inside a commit message.
import { input, commands, git } from './lib.mjs'

const cmd = String(input().tool_input?.command || '')

// Files that switch the guards on or off.
const isGuard = (x) =>
  /(^|\/)(\.githooks|\.claude\/hooks|\.claude\/settings(\.local)?\.json|\.git\/(config|hooks))(\/|$)|push-guard/i.test(
    String(x).replace(/\\/g, '/'),
  )
const WRITE_ANY = /^(rm|rmdir|unlink|del|erase|rd|ren|rename|mv|move|move-item|remove-item|ri|truncate|tee|shred|chmod|chattr|chown|icacls|attrib|set-content|out-file)$/
const WRITE_DEST = /^(cp|copy|copy-item|install|rsync|ln)$/
const ENV_BAD = /^GIT_CONFIG_(COUNT|KEY_\d+|VALUE_\d+|PARAMETERS|GLOBAL|SYSTEM|NOSYSTEM)=/i
const noVerify = (x) => x.length >= 6 && x.startsWith('--no-v') && '--no-verify'.startsWith(x)

// An alias body that pushes or commits without the hooks.
const badAlias = (v) => {
  const ws = String(v).split(/[\s;&|()]+/).filter(Boolean)
  return ws.some(noVerify) || (ws.some((x) => /^(push|commit)$/.test(x)) && ws.some((x) => /^-[a-z]*n[a-z]*$/.test(x)))
}

function bad({ w, env }) {
  if (env.some((x) => ENV_BAD.test(x)) || w.some((x) => ENV_BAD.test(x))) return true
  if (!w.length) return false
  const c0 = w[0].replace(/\\/g, '/').split('/').pop().toLowerCase().replace(/\.exe$/, '')
  const rest = w.slice(1)
  if (WRITE_ANY.test(c0) && rest.some(isGuard)) return true
  if (WRITE_DEST.test(c0) && isGuard(rest[rest.length - 1] || '')) return true
  if (/^(sed|perl)$/.test(c0) && rest.some((x) => /^-[a-z]*i/.test(x)) && rest.some(isGuard)) return true
  // Redirects into a guard file.
  if (w.some((x, i) => /^\d*>>?(.*)$/.test(x) && isGuard(x.replace(/^\d*>>?/, '') || w[i + 1] || ''))) return true

  const g = git(w)
  if (!g) return false
  const a = g.args
  // Setting the hooks path to the guard's own folder (the install step) is allowed.
  if (g.sub === 'config' && !g.pre.length && a.length === 2 && /^core\.hookspath$/i.test(a[0]) && /^"?\.githooks"?$/.test(a[1])) return false
  if (g.pre.some((x) => /^core\.hookspath/i.test(x))) return true
  if (g.pre.some((x) => /^alias\./i.test(x) && badAlias(x.replace(/^[^=]*=/, '')))) return true
  if (['git rm', 'git mv'].includes(`git ${g.sub}`) && a.some(isGuard)) return true
  if (a.some(noVerify)) return true
  if (g.sub === 'commit' && a.some((x) => /^-[a-z]*n[a-z]*$/.test(x))) return true
  if (g.sub === 'config') {
    const flags = a.filter((x) => x.startsWith('-'))
    // New syntax: `git config set|unset|get <key> ...` behaves like the old flags.
    const plain = a.filter((x) => !x.startsWith('-'))
    if (/^(set|unset)$/.test(plain[0] || '')) {
      plain.shift()
      if (plain[0] && /^core\.hookspath$/i.test(plain[0]) && !(plain[0] && plain[1] && /^"?\.githooks"?$/.test(plain[1]))) return true
    }
    if (/^alias\./i.test(plain[0] || '') && badAlias(plain.slice(1).join(' '))) return true
    if (flags.some((x) => /^(--remove-section|--rename-section)$/.test(x)) && /^core/i.test(plain[0] || '')) return true
    if (flags.some((x) => /^(--edit|-e)$/.test(x))) return true
    if (/^core\.hookspath$/i.test(plain[0] || '')) {
      if (flags.some((x) => /^--(unset|unset-all|replace-all)$/.test(x))) return true
      if (flags.some((x) => /^(--get|--get-all|--get-regexp|--list|-l)$/.test(x))) return false
      return plain.length > 1
    }
  }
  return false
}

if (!commands(cmd).some(bad)) process.exit(0)
process.stderr.write(
  'Blocked: this would bypass the push guard. Fix what it reports. If an exception is approved, put a line "push-guard-skip: <approved reason, at least 5 words>" in the tip commit message instead.\n',
)
process.exit(2)
