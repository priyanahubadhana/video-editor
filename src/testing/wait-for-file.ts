import { existsSync } from 'node:fs'
import { watch } from 'node:fs'
import { basename, dirname } from 'node:path'

/**
 * Resolves once `path` exists. Event-driven: watches the folder, so no polling and no timer. Helpers that note a pid write the file whole and then
 * rename it into place, so the file never shows half-written.
 */
export function waitForFile(path: string): Promise<void> {
  return new Promise((seen) => {
    const watcher = watch(dirname(path))
    watcher.on('change', (_event, name) => {
      if (name === basename(path) && existsSync(path)) { watcher.close(); seen() }
    })
    if (existsSync(path)) { watcher.close(); seen() }
  })
}
