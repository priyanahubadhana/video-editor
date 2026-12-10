# /mp-code-review of the silence cutter (fixed point 7f586f3, 10 Dec 2026)

## Standards (Opus sub-agent, summary)
Hard: (1) cut-command.ts uses the file system directly (builder.md: one adapter per side effect); (2) `as` casts in ffmpeg.ts:62 and cli.ts:23; (3) the CLI-spawn test helper and temp-dir cleanup copied into 3 e2e files (builder.md: shared test data in src/testing/).
Judgement: JSON.parse → any in e2e tests; SpeechPart/Silence/CutList.parts/Part shapes declared 3–4 times; positional args (snapToFrames(parts, fps, clipSeconds)); merge loop duplicated in planner and snapper; repeated flag parsing in cli.ts; runCut does 7 jobs (Divergent Change); dead `fake` var in replay-guards.mjs; CUT_STYLES repeats its key.

## Spec (Opus sub-agent, summary)
Wrong: (1) a clip with no video stream (.mp3/.wav) crashes with a stack trace (parseProbe throws a plain Error; cli rethrows non-CutError) — breaks "exit … with a plain message"; (2) a failed render can leave a partial .mp4.
Partial: planner table lacks "all silent" and explicit start/end silences; the ffmpeg-failure test fails at ffprobe, not at render.
Not asked but fine/logged: --out, symlink/case inbox check, atomic claims + concurrency test, stricter flag parsing, yuv420p, video-stream length.

Totals: Standards 3 hard + 9 judgement (worst: file-system calls outside an adapter). Spec 2 wrong + 2 partial (worst: audio-only clip crashes with a stack trace).
Every item is in ticket 05 or a logged decision.
