# 02: Cut styles and noise floor

**What to build:** `--style calm|normal|punchy` picks the minimum silence and padding; `--noise <dB>` sets the noise floor. Speech parts shorter than 0.15 s (measured before padding) are dropped. The chosen style and noise floor are saved in the cut list and printed.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] calm keeps a 0.6 s pause that normal and punchy remove (end to end or planner, whichever is the higher seam that proves it)
- [ ] punchy keeps less padding than normal (planner)
- [ ] A 0.1 s bump between two silences is dropped (planner)
- [ ] `--noise -30` reaches ffmpeg and is saved in the cut list
- [ ] An unknown style stops with exit code 1 and a message listing the three styles
