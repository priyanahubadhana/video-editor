import { readdirSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'

const VIDEO = new Set(['.mp4', '.mov', '.m4v', '.mkv', '.webm', '.avi'])

/** The one place that looks into a folder of reference videos (it only reads). Gives the videos in it, by name: not hidden files, half-made `.partial.` ones or sub-folders. */
export function listVideos(folder: string): string[] {
  return readdirSync(folder)
    .filter((name) => VIDEO.has(extname(name).toLowerCase()) && !name.startsWith('.') && !name.includes('.partial.'))
    .map((name) => join(folder, name))
    .filter((path) => statSync(path).isFile())
    .sort()
}
