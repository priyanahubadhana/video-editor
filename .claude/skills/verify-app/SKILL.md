---
name: verify-app
description: "Drive the video-editor `cut` CLI (node src/cli.ts cut <clip> [--style calm|normal|punchy] [--noise dB] [--out folder]) on a synthetic spoken-word clip and prove it works: silences removed, speech kept, audio and video in sync, raw footage untouched. Use after changing anything under src/ or e2e/, or when asked to confirm a cut in the real app rather than only in tests."
---

# Verify the `cut` CLI

Surface: a short-lived Node 22 CLI. It reads a raw clip, runs ffmpeg, writes `<out>/<name>.cut.mp4` and `<name>.cut.json`. Everything goes through one helper, `scripts/verify.mjs` (run from the repo root; Node built-ins only, no shell, same on Windows). Terms (raw clip, cut list, join, style) are in `GLOSSARY.md`. Never-ever rule 3 applies: raw footage in `inbox/` is the owner's original. This skill never reads a real `inbox/` for writing; it works on a temp copy or a made-up clip.

```
V=.claude/skills/verify-app/scripts/verify.mjs
node $V doctor                  # read-only; run first, and whenever anything looks odd
node $V make-talk [--from <clip>]   # builds the work folder + clip (a --from clip is copied, never used in place)
node $V journey cut-styles      # scripted journeys (see features/): cut-styles, captions, zooms, edit, learn, compare
VE_PYTHON=<python with pywhispercpp> node $V journey captions|edit   # real Whisper, model at models/ggml-base.en.bin
node $V journey zooms           # cut then zoom on a two-square marker clip
VE_PYTHON=<python with pywhispercpp + mediapipe> node $V journey thumb   # thumbnails of a talking portrait clip (features/thumb.md)
# add --sabotage <name> to feed one check wrong data on purpose (proves the check can fail; see features/)
node $V measure <in> <out> [dir]    # evidence numbers for any pair, for the unscripted features
node $V cleanup                 # removes temp work folder + pids we started; keeps evidence
```

## Journeys beyond cut
`journey captions` (caption on the talk clip: word match vs the known script >= 90%, each speech onset has a caption on screen within 0.15 s, every cream pill inside the 5% side margins, A/V equal), `journey zooms` (marker clip: zoom switch frames = cut join frames, push step <= 0.1% and no repeated frame, stills either side of each join) `journey edit` (finished file, A/V equal, pill on screen), `journey learn` (edit in a made-up preset, learn it back: padding and punch-in within 10%, caption look, reference numbers, picture look in the report) and `journey compare` (that edit scores >= 90 against its own style, 15 lower against punchy, report with --out). Evidence per journey in `<run>/<journey>/` plus `raw-checksum-<journey>.txt`. Doctor reports (without failing) whether Whisper's python module and the model file are there, and how to install them. `journey thumb` (three 1280x720 thumbnails under 2 MB, time-stamp corner plain wash, title from the words, check picture). Details: features/captions.md, zooms.md, edit.md, learn.md, compare.md, thumb.md.

## Launch
No server. Launch = nothing to build (the CLI runs TypeScript directly on Node >= 22.18; no `npm install` is needed for the CLI itself). Each drive is one process: `node <repo>/src/cli.ts cut <clip> --style <s> --out <folder>` with the temp work folder as cwd. Ready = the process exits 0 and prints one summary line. Progress lines (`rendering part N of M`) go to stderr. `make-talk` makes `$TMP/verify-cut-XXXX/inbox/talk.mp4` (read-only file and folder, like the owner's inbox) and records its sha256 in `.scratch-out/verify/current.json`. Several runs side by side are safe for the CLI (output names are claimed atomically), but this helper keeps one live run at a time: cleanup the old one first.

## Doctor
`node $V doctor` checks Node version, `src/cli.ts`, ffmpeg and ffprobe on PATH, the ffmpeg filters `flite`, `anoisesrc`, `silencedetect`, the `libx264` encoder, that the CLI prints usage with exit 1, and that no earlier run left a work folder. Exit 0 and `DOCTOR OK` means worth driving. A missing `flite` filter means the ffmpeg build lacks libflite: use `make-talk --from <clip>` with any spoken clip instead.

## Drive
1. `node $V make-talk`. The clip is 6 flite (voice `slt`) sentences, about 18.5 s, 640x360 25 fps, with planned gaps of 0.35-1.4 s (`talk-truth.json`; flite adds its own ~0.2 s of tail silence, so planned gaps are lower bounds) and pink-noise room tone near -48 dBFS (under the default -35 dB floor).
2. `node $V journey cut-styles` runs `cut --style calm`, `normal`, `punchy` (each `--out <work>/out/<style>`) and asserts: exit 0, both files exist, style in the cut list, output shorter, audio and video durations within one frame (0.04 s), loud speech kept >= 95%, output length equals the cut list's, calm > normal > punchy in length, raw checksum unchanged.
3. The other features (safety, joins, interrupt, render at size) are recipes in `features/`; they use the same work folder and `measure`. Hand-run commands the same way: `node src/cli.ts cut <clip> ...` with cwd = the work folder printed by `make-talk`.

## Evidence
Goes to `.scratch-out/verify/<timestamp>/` (gitignored, outside the temp work folder). Per style folder: `command.txt` (exact command + exit), `summary.txt` (stdout line), `stderr.txt`, `cut-list.json`, `ffprobe-input.json` / `ffprobe-output.json` (stream durations, audio vs video), `numbers.json` (incl. loud-speech-kept %: 10 ms windows above -30 dBFS, output count over input count), `still-1..3.png` (at 10%, 50%, 90% of the output; look at them). Run level: `raw-checksum.txt` (before/after), `talk-truth.json`, `journey-cut-styles.json`.

Proof standards: drive the real CLI as a user would (no calling `src/` functions, no fake ffmpeg in a verify run; the fakes in `src/testing/` belong to e2e tests); show the command, the result, and the side effects (files written, raw checksum). A pass line without the numbers behind it is not proof. A 100% "kept" number only proves speech was not cut; the length drop proves pauses were removed; check both. Failures are reported with the reason, never by weakening the journey.

## Cleanup
`node $V cleanup`: kills pids recorded by this run (none today: the CLI exits on its own), restores write permission on the temp inbox and deletes only a folder named `verify-cut-*`, removes `current.json`. Evidence stays. Run it after a failed attempt too. Never kill by process name.

## Helpers
`scripts/verify.mjs` (above). For the unscripted features, `src/testing/make-clip.ts` (tone/silence clips, long clips) and `decode-audio.ts` are the repo's own helpers, but they are test-support code; prefer `make-talk` for realistic speech.

Feature map: [features/README.md](features/README.md).
