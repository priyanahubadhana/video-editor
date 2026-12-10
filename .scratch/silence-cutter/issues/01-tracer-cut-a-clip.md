# 01: Cut a clip end to end (normal style)

**What to build:** `node src/cli.ts cut <clip>` reads a raw clip, finds silences of 0.5 s or more below -35 dB, keeps the speech parts with 0.12 s padding (merging parts that touch), renders a frame-accurate output to `out/<name>.cut.mp4`, writes `out/<name>.cut.json` and prints before/after length. The thinnest complete path through reader, planner, renderer and command.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Cut planner: no silences → one speech part covering the whole clip
- [ ] Cut planner: a middle silence is removed, with padding kept on both sides
- [ ] Cut planner: padding never goes below 0 or past the clip's end; parts that touch after padding merge
- [ ] Silence reader parses ffmpeg silencedetect output, including a trailing silence with no end
- [ ] End to end on a synthetic clip (1 s tone, 2 s silence, 1 s tone): output length = planned length within one frame, JSON lists the speech parts
- [ ] Prints source length, output length and % removed
