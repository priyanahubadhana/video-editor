# 07: Shape the code so the next steps (captions, zooms, styles) plug in cleanly

**What to build:** no visible change for the creator except plainer errors; the code takes the shape the thermo quality review asked for, so a new pipeline step is a new folder plus one line in the command table. Source: .scratch/silence-cutter/review-thermos.md ("Code quality" and the LOW bug items).

**Blocked by:** 06

**Status:** ready-for-agent

- [ ] One user-facing error type (exit 1 bad input, exit 2 tool failure) imported directly by the CLI; a last-resort handler prints a plain message (no stack trace) for any other error, e.g. `--out` pointing at an existing file, EACCES (test both)
- [ ] `detectSilence(clip, { noiseDb, minSilence })` returns silences (parsing inside the adapter); the fake returns plain silences
- [ ] The cut step returns data `{ list, videoPath, listPath }`; the CLI formats the summary
- [ ] The cut list stores the full resolved settings (minSilence, padding, noise, join fade) and the source as an absolute path; old fields stay readable
- [ ] Styles are data: a style is an id plus settings; the three built-ins are defaults; a cut list made with an unknown style id still parses
- [ ] The output folder adapter is generic over step and artifacts (no cut-list type inside it); it never deletes a file it didn't create (abandon checks ownership)
- [ ] CLI parsing is a pure function with a command table and a flag table, unit-tested without spawning processes; e2e keeps only smoke cases for parsing (move, don't drop: each parsing assertion still runs somewhere)
- [ ] Layout: src/domain, src/adapters, src/steps/cut, src/render, src/cli.ts; one shared isRecord/parsing helper
- [ ] Before rendering, check ffmpeg has libx264 and say plainly if not
