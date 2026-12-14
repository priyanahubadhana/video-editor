# Render at size

A long 1080p clip with many parts renders without ffmpeg using more than about 1 GB.

## Sub-features

- `size-memory`: peak ffmpeg resident memory under 1024 MB (Linux only, read from /proc).
- `size-parts`: all parts rendered, output length matches the cut list.

## How to get to it (user POV)

- `cut` on a 2 minute 1080p recording.

## Driving it with verify.mjs

Preconditions: Linux (the memory number needs /proc); a minute of free CPU, one render at a time.

- **Make the clip.** Loop a 5 s 1080p encode: `ffmpeg -f lavfi -t 5 -i testsrc2=size=1920x1080:rate=25 -c:v libx264 -preset ultrafast $W/loop.mp4`, then `ffmpeg -stream_loop 24 -i $W/loop.mp4 -i $W/inbox/talk.mp4 -map 0:v -map 1:a -c:v copy -c:a aac -t 120 $W/big.mp4` (talk audio is 18 s; add `-af apad` for a 120 s track), or reuse `makeLongClip` from `src/testing/make-clip.ts`.
- **Run and watch.** `node <repo>/src/cli.ts cut $W/big.mp4 --out $W/out/big &` and sample `grep VmHWM /proc/<ffmpeg pid>/status`; `src/testing/measure-memory.ts` does this sampling (`e2e/scale.test.ts` shows the call).
- **Observe.** Exit 0, `ffprobe` of the output shows 1920x1080, audio and video within one frame, peak under 1024 MB.

## Gotchas

- Unscripted and slow; not run in the first proof.
- No /proc on Windows or macOS: memory cannot be measured there this way; report only the exit code and sync.
