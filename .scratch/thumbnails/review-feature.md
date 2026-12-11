# Thumbnails feature review (11 Dec 2026), range 56697fa..afa47e0

Four reviewers: mp-code-review Standards + Spec (Opus), thermo-nuclear bugs, thermo-nuclear code quality. Verdict: no high bugs; 2 medium; look gaps vs the owner's template; tidy-ups at the seams. Fixes: issues 06 (bugs, spec gaps) and 07 (shape, look). Corner question sent to the owner (card): let the body run under the time-stamp corner like template 1?

## Bugs (thermos)
- M1 2 MB limit has no slack (grainy 1080p 1,957,265 B; 4K 1,893,605 B); over the limit the whole run exits 2. RGBA saved though opaque. Limit uses 2 MiB, YouTube means 2,000,000.
- M2 `edit --thumbnails` never calls check(): a missing MediaPipe/model fails after the full edit + a second Whisper pass, without printing the finished video.
- L fetch-face-model uses /latest/ with a pinned sha256; no timeout / size cap.
- L probe seconds 0/NaN → vague "-ss NaN" error.
- L Windows Git Bash: pre-push `ln -s models` copies ~150 MB per pushed commit.
- L Ctrl+C during cutout and during edit --thumbnails untested; size test only on a flat grey clip.

## Spec
- Blink not scored (Q2) though ticket 01 ticked; logged as known.
- edit --thumbnails can't pass --title (Q4).
- Short clip → variant 3 reuses variant 1's frame (story 2) — say so in the output.
- Unasked: thumb.json (kept: useful for redo/audit; logged); file names thumb.1..3 (builder pick, logged).
- Look: person small (≈480 px tall vs template ≈ full height to the corner); title box runs to x 760 over the wash (template stops ≈ 700); variant 3 arrow runs backwards with a long first line; flag strip on the cutout (MediaPipe).

## Code quality / standards
- `as` casts in thumb-command.ts and thumbs-check.ts; `ARTIFACTS[i] ?? '1.png'` silent fallback.
- Frame grab in mediapipe-helper runPiped ffmpeg-only mode duplicates Ffmpeg adapter → add ffmpeg.pngFrame; `inputPath` copy of ffmpeg.ts `input`.
- cutout.ts decides the framed-photo fallback (domain decision in an adapter).
- StepEnv faceFinder?/cutoutMaker? optional then runtime throw → required.
- thumb-layout: variant ternaries → one VARIANT table; unnamed numbers; checkedTitle lays out 3 SVGs to test fit → checkTitleFits.
- Cutout type used as a general SVG image → SvgImage module; data-URI builder twice (one hard-codes 1280x720).
- probe per moment; same moment cut out twice; png-pixels duplicates; placeholder-cutout bypasses rasterise; switch flag stored as ''; ThumbResult.videoPath is the input (elsewhere output); face null vs undefined.
