# 03: Never lose work, and clear messages for odd clips

**What to build:** the command never overwrites (adds -2, -3 to the name), refuses an output inside `inbox/`, and handles odd clips: missing file, no audio track, only silence (exit 1, nothing written), no pauses (re-encoded copy plus "nothing to cut"). ffmpeg failures exit 2 with ffmpeg's last lines.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Running twice on the same clip writes `.cut.mp4` and `.cut-2.mp4`; the first file is unchanged
- [ ] A missing file, a clip with no audio track and an all-silent clip each exit 1 with a plain message and write nothing
- [ ] A clip with no pauses writes an output of the same length and says "nothing to cut"
- [ ] The raw clip's bytes are unchanged after every run (checksum before and after)
- [ ] `--out` pointing inside inbox/ is refused with exit 1
- [ ] Running from inside inbox/ is refused (exit 1); outputs never land under inbox/
- [ ] ffmpeg or ffprobe missing → exit 2 with a plain message (no raw stack trace)

## Comments
- Review of 01 (10 Dec): output folder is `out/` under the current folder, so running inside `inbox/` writes `inbox/out/`; outputs and JSON are overwritten (`-y`, writeFileSync). Covered by the two lines above and the never-overwrite line.
- Review of 01: silence detection ignored ffmpeg's exit status; a missing ffmpeg or a clip with no audio crashed with a raw trace.
