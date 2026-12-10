# 01: Tracer: caption a video end to end (plain style)

**What to build:** `caption <video>` runs the transcriber, groups words into lines, writes an ASS file with the brand font, size and position (16:9 only), burns it in, and writes `.captioned.mp4`, `.srt`, `.words.json` through the output-folder adapter. Spec: .scratch/captions/spec.md.

**Blocked by:** none
**Status:** ready-for-agent

- [ ] Fake transcriber for tests (script printing fixed JSON words), real adapter runs scripts/transcribe.py
- [ ] Transcriber output parsed and validated at the boundary (bad JSON → exit 2, plain sentence)
- [ ] Lines: max 3 words / 22 chars, break at sentence ends and pauses ≥ 0.30 s, no overlaps
- [ ] ASS with Atkinson Hyperlegible Bold 72 px, centre at 83% height, ink text; fonts from assets/fonts (OFL licence included)
- [ ] SRT written; words.json written
- [ ] Input untouched (checksum), never overwrites, refuses inbox (reuse adapter)
- [ ] Step registered in the step table; `--out` works
