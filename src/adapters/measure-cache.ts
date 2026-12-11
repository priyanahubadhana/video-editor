import { createHash } from 'node:crypto'
import { linkSync, lstatSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { isRecord } from '../domain/is-record.ts'
import type { VideoMeasures } from '../measure/video-measures.ts'

/** Keeps what was measured in each video between runs, keyed by the video as it is now: a changed video is measured again. */
export interface MeasureCache {
  /** The measures kept for `video`, or undefined when there are none for it as it is now. */
  read(video: string): VideoMeasures | undefined
  /** Keeps `measures` for `video`; a cache that cannot write keeps nothing and says nothing (it only saves time). */
  write(video: string, measures: VideoMeasures): void
}

/** Bumped whenever what measuring gives changes, so measures kept by an older editor are not used. */
const MEASURE_FORMAT = 2

/** Measures read back from a cache file, when they look like measures (a damaged or foreign file is ignored). */
function parseKept(text: string): VideoMeasures | undefined {
  let data: unknown
  try { data = JSON.parse(text) } catch { return undefined }
  const numbers = (value: unknown): boolean => Array.isArray(value) && value.every((item) => typeof item === 'number')
  if (!isRecord(data) || typeof data.name !== 'string' || typeof data.seconds !== 'number' || typeof data.shotChanges !== 'number' || !numbers(data.cutPauses) || !numbers(data.punches)) return undefined
  // checked enough for a file this editor wrote itself, in a folder of its own
  return data as unknown as VideoMeasures
}

/**
 * The measure cache in the folder `dir` (made when first written), one JSON file per video. A file's name is a hash of the video's full path, size and
 * modification time, `toolVersion` (asked once, when first needed) and the measure format, so it holds no part of a file name and a changed video,
 * tool or editor misses. Never overwrites: a file is written under a name of its own and then linked into place (two runs at once keep the first).
 * Does not write through a link: a cache folder that is a symbolic link is not used.
 */
export function fileMeasureCache(dir: string, toolVersion: () => string): MeasureCache {
  let version: string | undefined
  const fileFor = (video: string): string => {
    const { size, mtimeMs } = statSync(video)
    version ??= toolVersion()
    const key = createHash('sha256').update(JSON.stringify([MEASURE_FORMAT, version, resolve(video), size, mtimeMs])).digest('hex')
    return join(dir, `${key}.json`)
  }
  return {
    read(video) {
      try { return parseKept(readFileSync(fileFor(video), 'utf8')) } catch { return undefined }
    },
    write(video, measures) {
      try {
        const file = fileFor(video)
        mkdirSync(dir, { recursive: true })
        if (lstatSync(dir).isSymbolicLink()) return
        const partial = `${file}.${process.pid}.partial`
        writeFileSync(partial, JSON.stringify(measures), { flag: 'wx' })
        try { linkSync(partial, file) } catch { /* already kept, by this run or another: the same measures */ } finally { unlinkSync(partial) }
      } catch { /* a cache that cannot write only costs time */ }
    },
  }
}

/**
 * Where the measure cache lives: VE_CACHE_DIR when set; otherwise the system's folder for caches (LOCALAPPDATA on Windows, ~/Library/Caches on macOS,
 * XDG_CACHE_HOME or ~/.cache elsewhere), in video-editor/measures. Never in the owner's video folders.
 */
export function measureCacheFolder(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): string {
  if (env.VE_CACHE_DIR !== undefined && env.VE_CACHE_DIR !== '') return resolve(env.VE_CACHE_DIR)
  const caches = platform === 'win32' ? env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local')
    : platform === 'darwin' ? join(homedir(), 'Library', 'Caches')
      : env.XDG_CACHE_HOME ?? join(homedir(), '.cache')
  return join(caches, 'video-editor', 'measures')
}
