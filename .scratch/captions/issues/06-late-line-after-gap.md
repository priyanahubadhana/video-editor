# 06: Caption line late after a long pause

**Blocked by:** none
**Status:** ready-for-agent
Found by `verify journey captions` (10 Dec, evidence .scratch-out/verify/2026-12-10T19-23-12-985Z in the r4 worktree): the line after a 1.4 s pause appeared 0.175 s (earlier run 0.295 s) after its first spoken word; limit 0.15 s. Whisper stretched "disappear." across the gap and fit-words kept it, so the next line started late.

- [ ] Reproduce with a unit test from the journey's real word times (copy them into src/testing as fixed data)
- [ ] Every line appears within 0.15 s of its first word's speech onset; `verify journey captions` passes on two runs
