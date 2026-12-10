# Learn feature reviews (9edceae → 601a817), 11 Dec 2026

## mp-code-review Standards
No hard violations. Soft: glossary missing terms (reference video, learned style, punch-in, shot change, titles, caption look, compare score; "cut" vs "join" mixed in measure-video.ts); `as` casts on JSON in e2e tests; positional arg lists (compare row(), countWords); test-only exports (listVideos, captionsSeen). Smells: two `median`s with different contracts; hex parsing twice; compareText/compareMarkdown repeat; greyFrame/colourFrames repeat temp-read-cleanup; colours as bare strings; compare reverses learn's rounding; delta-e re-export middle man; vague names (name, MUCH, which); {width,height} retyped instead of VideoSize; learnStyle report builder 60 lines.

## mp-code-review Spec
Missing: verify journey `learn`; picture "look" (signalstats) not recorded nor logged; compare only 6 rows (no pace/cut rate/loudness/words per line); report shows spread only for unsure numbers; words-per-line not in unsure check; loudness→voice target blocked (logged).
Scope creep: compare --out (unlogged).
Wrong: compare treats "absent" (no captions, no zoom) as "not seen" and drops it from the score: an uncaptioned edit scores 100 against a captioned style.

## Thermo bugs
High: (1) learn can write a preset `edit` refuses (12 s pause → minSilence 22.5, padding 6; never validated with parseStyle before writing). (2) bare catch turns missing Whisper/ffmpeg/ENOSPC into "every video is broken", after hours. (3) Ctrl+C ignored for a long time (spawnSync everywhere), stopped video reported broken. (4) a 4 s 4000×16 clip uses 3.2 GB RAM / 1.7 GB temp (no width cap).
Medium: (5) 20 hour-long 4K references ≈ 12–18 h; WAVs kept until the end; no resume.
Low: (6) file names like `concat:x.mp4` or `-x.mp4` read as ffmpeg protocol/options (pass absolute path / file:). (7) symlink loop reason wrong; link to a folder named x.mp4 dropped silently.

## Thermo quality
Not approved: learn and compare don't share a measuring model; compare goes through learnStyle and undoes it (1.5x zoom reported at the editor's limit). Fields copied in 4 places. learnStyle mixes aggregate, preset and report. Drifting helpers (median, brightness weights, colour code, frame heights). Second hand-copied preset schema (LearnedPreset). Layer leaks (compare imports steps/learn; adapter imports learn domain). Dead code. Copy-pasted frame readers.
Top 3: one MEASURES table (read, toPreset, fromStyle, show, tolerance, verdict) driving learn medians, report, unsure and compare rows; split learn-style into aggregate/preset/report with presets serialized next to parseStyle; measuring to neutral src/measure/ + colour.ts + stats.ts, delete dead code.
