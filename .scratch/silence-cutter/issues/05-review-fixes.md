# 05: Fixes from /mp-code-review

**What to build:** the creator never sees a stack trace and never gets a half-written file; the code follows the repo's own standards. Source: .scratch/silence-cutter/review-mp-code-review.md.

**Blocked by:** 01, 02, 03, 04

**Status:** ready-for-agent

- [ ] An audio-only file (.wav, .mp3) exits 1 with a plain message ("no video in this file"), tested through the command
- [ ] A render failure (not a probe failure) exits 2 with ffmpeg's last lines and leaves no .mp4 or .json behind, tested with a fake ffmpeg that fails mid-render
- [ ] Planner table adds: all silent, silence at the very start, silence at the very end
- [ ] File-system work in the cut command goes behind one output-folder adapter (inbox guard + atomic name claim + JSON write), with a fake in unit tests
- [ ] One shared e2e helper for running the CLI and for temp dirs (src/testing/); no copies
- [ ] One `SpeechPart` type used by planner, snapper, cut list and tests; no duplicate shapes; one merge function
- [ ] No `as` casts in src/; e2e reads the cut list through a parser, not `any`
- [ ] snapToFrames and runCut take one options object; cli flag parsing in one table
- [ ] replay-guards.mjs: remove dead code, use mkdirSync

Won't fix (logged): console.log in the CLI is the product's output.
