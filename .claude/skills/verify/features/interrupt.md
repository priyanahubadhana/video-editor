# Interrupt (Ctrl+C)

Stopping a running cut leaves no half-made files; the name is given back and the exit code says it was stopped.

## Sub-features

- `interrupt-sigint`: SIGINT exits 130 and prints `Stopped by SIGINT. Nothing was left half-made in <out>.`
- `interrupt-sigterm`: SIGTERM exits 143.
- `interrupt-no-partials`: no `.cut.mp4`, no `.partial.*`, no `.cut.json` remain.

## How to get to it (user POV)

- Press Ctrl+C while a cut is rendering.

## Driving it with verify.mjs

Preconditions: a render that lasts long enough to catch. The 18 s talk clip renders in a few seconds; stretch it: `ffmpeg -stream_loop 20 -i $W/inbox/talk.mp4 -c copy $W/long.mp4` (about 6 minutes).

- **Start.** Spawn `node <repo>/src/cli.ts cut $W/long.mp4 --out $W/out/int` from `$W` as a background process; record its pid yourself.
- **Stop.** Once stderr shows `rendering part`, send `kill -INT <pid>` (Windows: not reproducible this way, see Gotchas).
- **Observe.** Exit code 130, the `Stopped by SIGINT` line, `ls $W/out/int` empty or missing, and `ps` shows no leftover ffmpeg for that clip.
- Kill only that pid; never by process name.

## Gotchas

- Windows has no `kill -INT`; Ctrl+C in an interactive console is the only real path there and is not scriptable from this helper. Report it as unverified on Windows.
- Unscripted: `e2e/interrupt.test.ts` uses a fake hanging ffmpeg; a verify run must use the real one.
