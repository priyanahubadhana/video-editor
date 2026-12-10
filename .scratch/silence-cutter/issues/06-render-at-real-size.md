# 06: Render real-length, high-resolution footage safely

**What to build:** a 10-minute 1080p talking-head clip with ~150 pauses cuts on a normal laptop: memory stays flat, the command never overflows Windows' command-line limit, Ctrl+C leaves no half-made video, and the owner sees progress. Source: .scratch/silence-cutter/review-thermos.md (A1, A2, A3, LOW items) and the quality review's 1a.

**Blocked by:** 05

**Status:** ready-for-agent

- [ ] A pure render-plan module turns a cut list into a typed render description (per-part trims + join treatment); the ffmpeg adapter only runs it. The join fade length lives in the plan/cut list, not as a hidden constant in the adapter.
- [ ] Peak memory of ffmpeg while cutting a 2-minute 1920x1080 clip with 40 parts stays under 1 GB (measured in a test, e.g. via /usr/bin/time -v or polling /proc; skip-with-reason only where that measurement isn't available)
- [ ] No ffmpeg argument or command line grows with the number of parts beyond a small constant (graphs/lists go in files: concat list, -filter_complex_script); test asserts command length stays under 8,000 chars for 600 parts
- [ ] Output stays frame-accurate and in sync: video and audio lengths within one frame of the planned length; join fades still pass the existing joins tests unchanged
- [ ] Rendering goes to a temporary name in the output folder and is renamed only on success; the cut list is written only after; SIGINT/SIGTERM or a failure removes the temp file and the claim (test: kill mid-render, nothing playable or empty left behind)
- [ ] Progress: prints "rendering part N of M" (or a percent) at least every few seconds on long renders
- [ ] A signal-killed ffmpeg reports the signal name, not "exit null"
- [ ] Silence detection and rendering use the same audio stream (the first audio stream), chosen explicitly
- [ ] engines in package.json says the Node version that can run .ts directly (>=22.18)

Hint from the manager (not binding): render each part to an intermediate segment (accurate seek with -ss/-to + re-encode, PCM audio in .mkv to avoid AAC priming gaps), apply the join fades per segment, then join with the concat demuxer and encode audio once. Segments can live in a temp folder next to the output and are removed after. Measure; if a single-pass select/aselect is simpler and as accurate, that's fine too.
