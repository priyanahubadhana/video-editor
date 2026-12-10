import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A stand-in CLI that will not stop: it ignores SIGTERM and spins in a busy loop, after starting a helper process of its own (a node kept alive by an open listener, not a timer).
 * It writes its pid to `<dir>/spinner.pid` and the helper's to `<dir>/helper.pid`, each written whole and then renamed into place. Returns the script path.
 */
export function writeSpinningCli(dir: string): string {
  const script = join(dir, 'spinning-cli.mjs')
  writeFileSync(script, `
import { spawn } from 'node:child_process'
import { writeFileSync, renameSync } from 'node:fs'
const here = ${JSON.stringify(dir)}
const note = (name, pid) => { writeFileSync(here + '/' + name + '.tmp', String(pid)); renameSync(here + '/' + name + '.tmp', here + '/' + name) }
process.on('SIGTERM', () => {})
const helper = spawn(process.execPath, ['-e', 'process.on("SIGTERM", () => {}); require("node:net").createServer().listen(0)'], { stdio: 'ignore' })
note('helper.pid', helper.pid)
note('spinner.pid', process.pid)
for (;;) { /* spin */ }
`)
  return script
}
