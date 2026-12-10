import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Makes a folder holding an `ffmpeg` that behaves like the real one except when it renders
 * (the call with `-filter_complex`): it writes half an output file, prints an error and exits 1.
 * Put the returned folder first on PATH. Probing and silence detection still use the real tools.
 */
export function makeRenderFailingBin(dir: string): string {
  const bin = join(dir, 'fake-bin')
  mkdirSync(bin)
  const script = join(bin, 'ffmpeg')
  writeFileSync(script, `#!/bin/sh
case " $* " in
  *" -filter_complex "*)
    for last; do :; done
    printf 'half a file' > "$last"
    echo 'fake render failed: disk went away' >&2
    exit 1 ;;
esac
exec /usr/bin/ffmpeg "$@"
`)
  chmodSync(script, 0o755)
  return bin
}
