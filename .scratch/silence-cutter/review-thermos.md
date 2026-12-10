# /thermos on workflow-setup (7f586f3...HEAD), 10 Dec 2026

Two Opus reviewers (bugs/security; code quality), run as general agents reading the role files from disk (the custom agent types weren't registered).

## Bugs (thermo-nuclear-review), worst first
1. HIGH, verified: render memory grows with clip length × parts × frame size (one trim branch per part into one concat). 1 min 720p with 12 parts = 4.16 GB; 50 min = OOM-killed at 13.9 GB. A normal 10-minute 1080p video won't finish. → ticket 06
2. HIGH on Windows, computed: the whole filter graph is one command-line argument; Windows caps a command line at 32,767 chars ≈ 140–170 parts (11–14 min). → ticket 06 (-filter_complex_script)
3. MED-HIGH, verified: Ctrl+C leaves a truncated but playable .mp4 and an empty .json. → ticket 06 (temp name + rename)
4. MED: e2e can't pass on Windows (.cmd shim never used by spawn; directory symlinks need admin) → pre-push would block the owner. → ticket 08
5. MED: inbox/ not gitignored → raw footage could be committed. → fixed by manager now
6. LOW: abandon() could delete a file another program created; non-CutError stack traces (e.g. --out is a file); "exit null" on signals; silence detected on a different audio track than rendered; JSON source relative to cwd; engines says >=20 but .ts needs 22.18+; no progress; no libx264 check. → tickets 06/07
B. Guards (workflow copy): Windows backslash path compare lets Write C:\…\inbox\raw.mp4 through; many inbox/rm/find/mv gaps; guard files and settings.local.json writable; `--no-veri` abbreviation; GIT_CONFIG_* env; chmod -x pre-push; pre-push tests the working tree and hides output; reset via `git -C`; test helpers in src/testing unguarded; false alarms (cp of pre-push, commit message mentioning --no-verify). → manager hardens the copy (logged in WORKFLOW-LOG)

## Code quality (thermo-nuclear-code-quality-review): NOT APPROVED (shape, not mess)
Edit-plan logic (fades, filter graph) lives in the ffmpeg adapter; OutputFolder and CutError are cut-specific; detectSilence leaks stderr; runCut returns a sentence; CLI has no command table; cut list doesn't store full settings; styles are a closed union though the product wants style presets as data; layout won't scale to many steps. Steps 1–3 must land before captions. → ticket 07

Verdict: not ready. Neither per-ticket reviews nor /mp-code-review found A1–A3 (scale, Windows, interrupts). Same pattern as the night test: only the release-level review asked "what happens at real size".
