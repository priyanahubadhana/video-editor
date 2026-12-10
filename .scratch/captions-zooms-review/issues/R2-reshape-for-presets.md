# R2: reshape so presets and new steps plug in (thermos quality 1–5)

**Blocked by:** R1
**Status:** ready-for-agent

- [ ] OutputFolder.produce(...) owns claim/abandon/commit and temp folders; no "should never happen" throws in commands; caption's file I/O moves behind it
- [ ] One request type per step; StepEnv.transcriber required
- [ ] Each step = settings + stage (video, settings, env) → result; edit folds over [cut, zoom, caption]; no placeholder paths or flag filtering
- [ ] One domain Style {cut, zoom, caption, terms}; calm/normal/punchy are Style values; a Style can be loaded from a JSON file later (parse + validate at the boundary, test with a sample preset)
- [ ] Ffmpeg exposes reencode(clip, filters, output, signal); zoom/captions build filters in render/
- [ ] No behaviour change: every existing test still passes unchanged (compare-tests shows no vanished tests)
