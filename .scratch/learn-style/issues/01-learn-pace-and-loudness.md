# 01: Tracer: learn pace, cuts and loudness into a preset

**Blocked by:** voice 02 (Style.voice) for the loudness field; the rest none
**Status:** ready-for-agent

- [ ] `learn <folder>` reads every video (read-only), measures pauses, shot changes per minute, words per minute (Whisper), LUFS
- [ ] Pure mapping to Style: minSilence/padding from kept pauses, zoom strength from cut rate, voice target from LUFS; medians + spread; "unsure" over 25%
- [ ] Writes style.json (valid preset, `extends` nearest built-in) + report.md in plain words
- [ ] Closed loop: references made by our editor at calm and punchy → learned within ±10%
