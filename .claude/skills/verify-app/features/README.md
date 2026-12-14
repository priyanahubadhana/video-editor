# Cut CLI verification map

Maintained source for verifying what a user of `node src/cli.ts cut` sees. Read this, then the feature file.

## Baseline preconditions

- Repo root is the cwd for `node .claude/skills/verify-app/scripts/verify.mjs` (called `$V` below).
- `node $V doctor` prints `DOCTOR OK`.
- `node $V make-talk` has made the work folder; its path and `inbox/talk.mp4` checksum are printed and kept in `.scratch-out/verify/current.json`.
- Run one render at a time (CLAUDE.md). Real `inbox/` is never written; never pass `--out` inside any `inbox` folder except in the refusal test, which uses the temp one.

## Driving conventions

- The user's command is literal: `node <repo>/src/cli.ts cut <clip> [--style calm|normal|punchy] [--noise dB] [--out folder]`, cwd = work folder.
- Exit codes: 0 done, 1 owner mistake (plain message), 2 unexpected (one plain line, no stack trace), 130/143 stopped by SIGINT/SIGTERM.
- Evidence goes to `.scratch-out/verify/<timestamp>/`; capture command, stdout, stderr, exit code, a second view of the files (ffprobe, checksum), stills.
- Cleanup with `node $V cleanup`; it keeps the evidence.

## Proof and skip reporting

- Raw checksum before and after is part of every proof.
- Say which entry point you drove; an unscripted feature run by hand is reported as hand-driven, not as scripted.
- If a precondition is missing, report the attempted command and the gap; do not pass it through another path.

## Features

- [Cut with styles](./cut-styles.md) - scripted: `journey cut-styles`.
- [Safety](./safety.md) - never overwrite, inbox refusal, odd clips.
- [Smooth joins and sync](./joins-sync.md) - no clicks at joins, audio and video agree.
- [Captions](./captions.md) - scripted: `journey captions` (needs Whisper).
- [Zooms](./zooms.md) - scripted: `journey zooms`.
- [Edit end to end](./edit.md) - scripted: `journey edit` (needs Whisper).
- [Learn](./learn.md) - scripted: `journey learn` (closed loop on our own edit; needs Whisper).
- [Compare](./compare.md) - scripted: `journey compare` (needs Whisper).
- [Thumbnails](./thumb.md) - scripted: `journey thumb` (real MediaPipe and Whisper).
- [Interrupt](./interrupt.md) - Ctrl+C / SIGTERM leaves nothing half-made.
- [Render at size](./render-size.md) - long 1080p clip, memory stays bounded.
