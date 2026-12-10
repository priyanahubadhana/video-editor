# Spec: learn a channel's editing style

## Problem
The owner wants edits "in the style of" channels they like, and their own taste, without tuning numbers by hand.

## Solution
- `learn <folder> [--name x] [--out folder]`: measures every video in the folder and writes `style.json` (a preset the editor already understands) and `report.md`.
- `compare <video> --style <preset>`: measures one video and shows how far it is from the style, number by number.

## User stories
1. I drop 3–10 videos of a channel into `styles/ali-like/` and run `learn`; I get a preset and a report I can read.
2. `edit my-clip.mov --style styles/ali-like/style.json` edits my clip in that style.
3. The report says, in plain words, what it found ("cuts every 2.1 s", "captions 3 words, at 80% height, white on dark box", "-14 LUFS") and which numbers it is unsure about.
4. `compare` tells me how close my edit is to the style and what to change.
5. My reference videos are only read, never changed; nothing is downloaded from the internet.

## Implementation decisions
- Measure adapters (ffmpeg scdet, silencedetect, ebur128, signalstats; Whisper words) return plain numbers; a pure domain `learnStyle(measures[]) → { style, report }` maps them to Style fields with medians and spreads.
- Caption detection: sample frames, find a steady text band in the lower half (high-contrast region present in many frames, changing every 1–3 s), read its height %, box colour, text colour, line width.
- Preset uses `extends` = the built-in style closest in pace.

## Testing decisions
- Closed loop with our own renders (known settings) → learned values within ±10%.
- Unit tests for the mapping with fixed measures; e2e on tiny synthetic clips.
- verify journey `learn`.

## Out of scope (later tickets)
YouTube channel URL via the official API (needs owner's key), b-roll detection, music style, colour grade step, taste thumbs-up loop.
