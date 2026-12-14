# Safety: never overwrite, inbox refusal, odd clips

The CLI must never lose the owner's data: raw footage stays byte-identical, earlier outputs are never replaced, `inbox/` is never an output place, and bad input gives one plain message.

## Sub-features

- `safety-no-overwrite`: second run makes `talk.cut-2.mp4/.json`; first files unchanged.
- `safety-inbox`: `--out` inside `inbox/` (also via symlink, or cwd inside inbox) exits 1, mentions inbox, writes nothing.
- `safety-odd-clips`: missing file, video with no audio, audio-only file: exit 1, plain message, no `out/`.
- `safety-raw-checksum`: raw clip sha256 unchanged after every case.

## How to get to it (user POV)

- Run `cut` twice on the same clip; run it with `--out inbox/edits`; run it on a missing path, a mute video, a .wav.

## Driving it with verify.mjs

Preconditions: `make-talk` done (work folder `$W`, clip `$W/inbox/talk.mp4`).

- **No overwrite.** From `$W`: run `node <repo>/src/cli.ts cut inbox/talk.mp4 --out out/s` twice. `ls out/s` shows `talk.cut.*` and `talk.cut-2.*`; `sha256sum` of the first mp4 is the same before and after the second run.
- **Inbox refusal.** `node <repo>/src/cli.ts cut inbox/talk.mp4 --out inbox/edits`. Exit 1, stderr says `Refusing to write into inbox/`; `ls inbox` still shows only `talk.mp4` (the temp inbox is read-only, which is a second guard; the refusal must come from the CLI message, not from EACCES).
- **Odd clips.** `cut $W/nope.mp4` (exit 1, "not found"); make a mute clip with `ffmpeg -f lavfi -t 2 -i testsrc2 -c:v libx264 $W/mute.mp4` and cut it (exit 1, "no audio"); `ffmpeg -f lavfi -t 2 -i sine $W/a.wav` and cut it (exit 1, "no video").
- **Proof.** `sha256sum inbox/talk.mp4` equals the checksum `make-talk` printed.

## Gotchas

- The temp inbox is chmod 555/444, so a bug that writes there fails with EACCES instead of showing damage; read the message to tell a CLI refusal from a permission error. Windows ignores these modes, so there the checksum and `ls` are the proof.
- Unscripted: no `journey safety` yet. The e2e file `e2e/safety.test.ts` covers the same cases; verify runs the real user path by hand.
