import { lstatSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

/** Folders our own steps leave in the OS temp folder, by the start of their names. */
export const CAPTIONS_TEMP_PREFIX = 'captions-'
export const ZOOM_TEMP_PREFIX = 'zoom-'
/** Every step's work folder (OutputFolder.withWorkFolder, ffmpeg's filter scripts); the two above are the names older versions used. */
export const WORK_TEMP_PREFIX = 'video-editor-'
const TEMP_PREFIXES: readonly string[] = [CAPTIONS_TEMP_PREFIX, ZOOM_TEMP_PREFIX, WORK_TEMP_PREFIX]

/** A work folder this much older than now (seconds) belongs to a run that is long gone. */
const STALE_AFTER_SECONDS = 86_400

/**
 * Removes the leftover work folders of a run that was killed hard: ours (by prefix), directly in `root` (the OS temp folder), untouched for more than a day.
 * A link is never followed or removed, whatever its name. Returns the names removed. A folder that cannot be removed (in use, no right) is left alone.
 */
export function removeStaleTemp(root: string, nowSeconds: number): string[] {
  const removed: string[] = []
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    // a Dirent from a link is a link, not a directory, so this skips links
    if (!entry.isDirectory() || !TEMP_PREFIXES.some((prefix) => entry.name.startsWith(prefix))) continue
    const path = join(root, entry.name)
    try {
      if (nowSeconds - lstatSync(path).mtimeMs / 1000 <= STALE_AFTER_SECONDS) continue
      rmSync(path, { recursive: true })
      removed.push(entry.name)
    } catch { /* in use or not ours to remove: leave it */ }
  }
  return removed
}
