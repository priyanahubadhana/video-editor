# Spec: Auto silence cutter

Status: ready-for-agent
Builds on: none (first feature), checked on 10 Dec 2026. Product context: docs/SPEC-draft.md (pipeline step 3, "Cut").
Grilling: .scratch/silence-cutter/grilling.md (Q1–Q11, all on Claude's picks after the owner's "you decide").

## Problem Statement

A raw talking-head recording is full of pauses: thinking gaps, breaths, the wait before a retake. Creator-style videos (Ali Abdaal, Varun Mayya, Dan Martell) feel fast because those gaps are gone. Removing them by hand in a timeline takes the owner an hour per video.

## Solution

One command takes a raw clip and writes a tighter video to `out/`, with the dead air removed, the words untouched and no pops at the joins. The owner picks how tight with a cut style (calm, normal, punchy). It also saves the cut list so later steps (captions, zooms) know where every speech part came from.

## User Stories

1. As a creator, I want to run one command on a raw clip and get a tighter video, so that I don't open a timeline.
2. As a creator, I want pauses longer than my style's limit removed, so that the video keeps pace.
3. As a creator, I want a little padding kept around each speech part, so that first and last sounds of words are not clipped.
4. As a creator, I want speech parts that end up touching to merge, so that there are no needless joins.
5. As a creator, I want tiny bumps and clicks (shorter than 0.15 s, measured before padding) dropped, so that stray noises don't become flashes.
6. As a creator, I want `calm`, `normal` and `punchy` styles, so that a calm explainer and a fast short both fit.
7. As a creator in a noisy room, I want to set the noise floor, so that room hum doesn't count as speech.
8. As a creator, I want my raw clip never changed, moved or overwritten, so that I can always start over.
9. As a creator, I want a new output name when a file already exists, so that I never lose an earlier edit.
10. As a creator, I want cuts that land on the exact frame, so that lips and sound stay in sync.
11. As a creator, I want a short fade at every join, so that cuts don't click.
12. As a creator, I want to see the length before and after and the % removed, so that I know what happened.
13. As a creator, I want a clear message for a clip with no sound or only silence, so that I know why nothing was made.
14. As a creator, I want a clip with no pauses still to come out (re-encoded), so that the next steps always have an output.
15. As a later pipeline step (captions, zooms), I want the cut list saved as JSON with each speech part's raw-clip start and end, so that I can map raw times to output times.

## Implementation Decisions

- **Modules (deep, small interfaces):**
  - *Cut planner* (pure): takes the clip length, the silences and the cut settings; returns the cut list (speech parts in order, in seconds of the raw clip). Padding, merging, tiny-bit dropping and clamping to the clip live here. No ffmpeg, files or clock.
  - *Silence reader* (adapter + pure parser): runs ffmpeg `silencedetect` with the noise floor and minimum length and turns its stderr into silences. A trailing silence with no end runs to the clip's end. Also reports clip length and whether there is an audio track (ffprobe).
  - *Renderer* (adapter): builds one ffmpeg filter graph that trims each speech part from video and audio, fades audio 10 ms at each join, and concatenates. H.264 CRF 18, AAC 192k, `+faststart`.
  - *Cut command*: parses arguments, picks the output name, refuses to write inside `inbox/`, runs reader → planner → renderer, writes the cut list JSON, prints the summary.
- **Cut styles** (minimum silence / padding): calm 0.75 s / 0.20 s; normal 0.50 s / 0.12 s (default); punchy 0.30 s / 0.06 s. Noise floor default -35 dB, `--noise <dB>` overrides.
- **Cut list JSON shape:** `{ source, style, noiseDb, sourceSeconds, outputSeconds, parts: [{ start, end }] }`, seconds as numbers.
- **Output name:** `out/<name>.cut.mp4` and `out/<name>.cut.json`; if either exists, `<name>.cut-2`, `-3`, …
- **Exit codes:** 0 done; 1 bad input (missing file, no audio, all silent, output inside inbox/); 2 ffmpeg failed (its last lines are shown).

## Testing Decisions

- Good tests check what the creator or the next step can observe: the speech parts in the cut list, the output's length, the files written, the message and exit code. Not internals.
- **Seam 1 (pure, fast): the cut planner.** Table of cases: no silences, silences at start/middle/end, padding clamps at 0 and at the clip end, merging, tiny-bit drop, all silent.
- **Seam 2 (end to end, real ffmpeg): the cut command** on synthetic clips made with ffmpeg's built-in test sources (a tone with known gaps), written to a temp folder. Asserts output length within one frame of the planned length, the JSON, the never-overwrite rule and the error cases. No network, no real footage in the repo.
- Prior art: none yet (first feature).

## Out of Scope

- Removing "um", filler words and repeated takes (needs Whisper word timings; the planner already accepts any silence list, so it plugs in later).
- Captions, zooms, b-roll, music, Adobe speech enhancement, a button app.

## Further Notes

- Numbers are first guesses; tune them on the owner's real footage (logged in docs/DECISIONS.md).
