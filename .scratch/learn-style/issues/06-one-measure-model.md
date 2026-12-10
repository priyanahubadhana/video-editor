# 06: One measuring model for learn and compare (thermos quality)

**Blocked by:** 05
**Status:** ready-for-agent

- [ ] VideoReading per video; one MEASURES table (id, read, toPreset, fromStyle, show, tolerance, verdict words) drives learn's medians, report lines, unsure list and compare rows; compare no longer goes through learnStyle
- [ ] compare gains pace (words/min), cut rate, loudness, words per line rows; report shows every number's spread
- [ ] learn-style split into aggregate / preset / report; presets serialized next to parseStyle (no second schema)
- [ ] Measuring in src/measure/; colour.ts and stats.ts shared; dead code removed (listVideos, captionsSeen, delta-e re-export); frame reader de-duplicated
- [ ] Picture look recorded (signalstats: brightness, contrast, saturation, warmth) in the report
- [ ] GLOSSARY.md terms added; "join" used consistently
- [ ] verify journey `learn` (closed loop) + `compare`
- [ ] No behaviour change in existing tests (compare-tests clean)
