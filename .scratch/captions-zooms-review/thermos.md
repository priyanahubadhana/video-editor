# /thermos: captions + zooms (792d537 → 5fe436d), 10 Dec 2026

## Thermo-nuclear review (bugs, security, real size, Windows, interrupt)
No high: no data loss, no secrets, inbox never written, no injection into ASS or filters (tested with quotes, brackets, colons, unicode in TMPDIR and --out).
Medium:
1. zoom-filter.ts:31-34 split→perspective→overlay resamples EVERY frame; 4K 4 s clip 7.7 s vs 0.46 s with perspective's own `enable`. ~1.9 h extra per 60-min 4K. Fix: perspective enable=, drop split/overlay.
2. edit re-encodes 3x at CRF 18 (cut, zoom, caption): 5–9 h for 60-min 4K, 3 full copies on disk, generation loss, no resume. Fix: zoom+captions in one graph/encode; reuse finished steps.
Low:
3. parseWords accepts newlines: an injected "Dialogue:" line lands in the ASS. Fix: collapse whitespace, reject control chars.
4. --words prompt on Python's command line can pass Windows' 32K limit, then error blames Python. Fix: stdin or temp file.
5. Windows unverified: non-ASCII model path in whisper.cpp; pyenv-win .bat VE_PYTHON; -filter_script:v deprecated in ffmpeg 7.
6. Hard kill leaves captions-*/zoom-* temp folders (115 MB WAV per hour). Fix: clean stale temp folders at startup.

## Thermo-nuclear code quality
Verdict not approved; layering sound, no file near 1k lines. Seams the next features will hit:
1. No single "style": cut styles, zoom strengths, caption look, channel words in four places keyed by strings. → one domain Style {cut, zoom, caption, terms}, parsed once; built-ins are three Style values.
2. edit re-parses other steps' flags (NOT_MADE_YET placeholder, only(), fake --strength), hand-codes step count. → split each step into settings + stage (video, settings, env) → result; edit = fold over stages.
3. claim/abandon/commit dance repeated 4x with "should never happen" throws. → OutputFolder.produce(...) owning try/abandon and temp folder.
4. Args/Request twins per step; optional StepEnv.transcriber forces a runtime throw. → commands take (args, env); transcriber required.
5. Ffmpeg grows a method per feature. → reencode(clip, filters, output, signal) primitive; filters built in render/; extractFrame for thumbnails.
Also: Spec #3 (push across cut) is structural: planZoom merges parts before deciding pushes; decide per part, then merge.
Order: 3, 4, 2, 1, 5.
