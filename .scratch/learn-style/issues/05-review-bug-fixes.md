# 05: Learn review bug fixes (thermos high/medium/low, spec "absent")

**Blocked by:** none
**Status:** done
Source: review-feature.md

- [x] Learned values clamped to parseStyle's limits (say so in the report when clamped); the preset is validated with parseStyle before it's written
- [x] Only unreadable-video errors skip a video; tool missing (exit 2), ENOSPC and other I/O re-throw with a plain sentence; the transcriber is checked once before measuring
- [x] Ctrl+C stops learn/compare within ~1 s: measuring tools run async with the abort signal; a stopped video is not reported as broken
- [x] Frame reading caps width (≤ 1920) and refuses extreme aspect ratios; expected bytes checked before reading
- [x] Per-video WAV deleted after transcription; per-video measures cached (size + mtime + tool version key) so a rerun resumes; print a rough time estimate
- [x] Inputs passed to ffmpeg/ffprobe as absolute paths (no protocol/option injection from names like `concat:x.mp4`, `-x.mp4`)
- [x] Symlink loop and link-to-folder named .mp4 get plain, correct skip reasons
- [x] compare: "no captions" / "no zoom" seen in a video are scored as differences against a style that has them (not "not seen")
