import { readdirSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { UserError } from '../domain/user-error.ts'

const VIDEO = ['.mp4', '.mov', '.m4v', '.mkv', '.webm', '.avi']

/**
 * The one place that looks into a folder of reference videos (it only reads). Gives the videos in it, by name: not hidden files, half-made `.partial.` ones or sub-folders.
 * Throws a UserError (exit 1) when the folder cannot be read or holds no video.
 */
export function listVideos(folder: string): string[] {
  let names: string[]
  try { names = readdirSync(folder) } catch { throw new UserError(`I cannot read the folder ${folder}. Check the path.`, 1) }
  const videos = names
    .filter((name) => VIDEO.includes(extname(name).toLowerCase()) && !name.startsWith('.') && !name.includes('.partial.'))
    .map((name) => join(folder, name))
    .filter((path) => statSync(path).isFile())
    .sort()
  if (videos.length === 0) throw new UserError(`${folder} has no videos to learn from (${VIDEO.join(', ').replace(/, ([^,]*)$/, ' or $1')}).`, 1)
  return videos
}

/** A file in the folder that looked like a video but could not be used, and why, in plain words. */
export interface SkippedVideo { readonly name: string; readonly reason: string }

/** The videos in a folder (as listVideos), and the ones it had to skip. */
export interface VideoFolder { readonly videos: string[]; readonly skipped: SkippedVideo[] }

export function readVideoFolder(folder: string): VideoFolder {
  return { videos: listVideos(folder), skipped: [] }
}
