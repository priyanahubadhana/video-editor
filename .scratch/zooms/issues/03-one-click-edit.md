# 03: One-click `edit`: cut → zoom → caption

**Blocked by:** 01, captions merged
**Status:** ready-for-agent

- [ ] `edit <raw> [--style] [--out]` runs the three steps through the step table, printing each step
- [ ] Every step's files are kept; final file name says what it is (`<base>.edited.mp4` pointing at the captioned output, or copy)
- [ ] A failing step stops the run with that step's plain error; Ctrl+C cleans the running step
- [ ] Real run on the talk clip: stills, total time measured
