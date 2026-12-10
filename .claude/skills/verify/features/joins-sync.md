# Smooth joins and sync

Where two speech parts meet there is a short fade, so no click is heard, and the video and audio of the result have the same length.

## Sub-features

- `joins-no-click`: audio within 2 ms of each join stays near zero or small.
- `joins-sync`: audio stream and video stream durations within one frame.
- `joins-cutlist`: join times follow from the cut list parts.

## How to get to it (user POV)

- Any `cut` that produces two or more speech parts; the user plays the result.

## Driving it with verify.mjs

Preconditions: `make-talk` done; `journey cut-styles` already run, or run one cut by hand.

- **Sync.** `node $V journey cut-styles` already asserts `|audio - video| < 0.04 s` per style; read `avDriftSeconds` in `<style>/numbers.json` and the two stream durations in `ffprobe-output.json`.
- **Joins.** Join times = running sum of `end - start` over `cut-list.json` parts (all but last). Decode around one with `ffmpeg -ss <t-0.05> -t 0.1 -i out/normal/talk.cut.mp4 -vn -f f32le -ac 1 -ar 48000 pipe:1` or compare with `peakAround` in `src/testing/decode-audio.ts`. Expect no sample jump at `t`.
- **Frames.** `still-2.png` should show a normal frame, not green or half-drawn.

## Gotchas

- Speech with padding leaves quiet audio at joins, so a click check on real speech is weak; the e2e test uses a loud hum at `--noise -15` to force audible joins. Do the same by hand for a real click test.
- Hand-driven only; evidence is the numbers plus your notes.
