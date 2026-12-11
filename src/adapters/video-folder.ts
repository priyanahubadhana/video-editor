import { lstatSync, readdirSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { SkippedVideo } from '../measure/video-measures.ts'
import { UserError } from '../domain/user-error.ts'

const VIDEO = ['.mp4', '.mov', '.m4v', '.mkv', '.webm', '.avi']

/** The videos in a folder, by name, and the ones it had to skip (a link to a file that is gone, a file it may not read). */
export interface VideoFolder { readonly videos: string[]; readonly skipped: SkippedVideo[] }

/** Why a video-named entry cannot be used, or undefined when it is a file to read, or 'folder' for a sub-folder (left out without a word; a link to a folder is named). */
function problemWith(path: string): string | 'folder' | undefined {
  try {
    const target = statSync(path)
    if (target.isFile()) return undefined
    return target.isDirectory() && lstatSync(path).isSymbolicLink() ? 'a link to a folder, not a video' : 'folder'
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined
    return code === 'ENOENT' ? 'a link to a file that is not there' : code === 'ELOOP' ? 'a link that points back to itself' : 'I am not allowed to read it'
  }
}

/**
 * The one place that looks into a folder of reference videos (it only reads). Gives the videos in it, by name: not hidden files, half-made `.partial.` ones or sub-folders;
 * a video-named entry that cannot be read (a broken link) is skipped and named with a plain reason.
 * Throws a UserError (exit 1) when the folder cannot be read or holds no video.
 */
export function readVideoFolder(folder: string): VideoFolder {
  let names: string[]
  try { names = readdirSync(folder) } catch { throw new UserError(`I cannot read the folder ${folder}. Check the path.`, 1) }
  const videos: string[] = []
  const skipped: SkippedVideo[] = []
  for (const name of names.filter((name) => VIDEO.includes(extname(name).toLowerCase()) && !name.startsWith('.') && !name.includes('.partial.')).sort()) {
    const problem = problemWith(join(folder, name))
    if (problem === undefined) videos.push(join(folder, name))
    else if (problem !== 'folder') skipped.push({ name, reason: problem })
  }
  if (videos.length === 0) throw new UserError(`${folder} has no videos to learn from (${VIDEO.join(', ').replace(/, ([^,]*)$/, ' or $1')}).`, 1)
  return { videos, skipped }
}

/** The videos readVideoFolder finds, without the skipped ones. */
export const listVideos = (folder: string): string[] => readVideoFolder(folder).videos
