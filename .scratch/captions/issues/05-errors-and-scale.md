# 05: Plain errors and real size

**Blocked by:** 01
**Status:** ready-for-agent

- [x] Python missing, pywhispercpp missing, model missing: exit 2 with one sentence naming what to install (test each with a fake)
- [x] Video with no audio: exit 1, plain sentence
- [x] Ctrl+C cleans temp files (same as cut)
- [x] 10-minute 1080p: time and peak memory measured and written in the ticket comments
- [x] e2e helper kills the CLI child when a test times out or fails (10 Dec: a child from a timed-out test of mid-development code spun at 100% CPU for 38 min, rewriting and deleting its .json)

## Comments

10 Dec, builder: 10-minute 1080p29.97 talking clip (the real 20 s talk.mov looped 30 times, 407 MB, in /tmp/c05-big), real model ggml-base.en, `caption talk10.mp4`:

- Wall time: 271 s (4.5 min), 1122 words in 443 lines.
- Split: transcribing alone 34 s; the x264 burn-in is most of the rest (about 225 s). Audio extraction and silence detection take a few seconds.
- Peak memory (VmHWM, sampled every 0.2 s): ffmpeg 646 MB (the burn-in), Python/Whisper 458 MB, node 87 MB, ffprobe 30 MB. The processes run one after another, so the peak of the run is about 650 MB.
- Does it grow with length? ffmpeg's x264 memory is flat in length. Whisper's only length-dependent part is the 16 kHz float audio, 38 MB for 10 min, about 230 MB for 60 min, so about 700 MB for an hour. Nothing to fix; no code change made for scale.
- Not measured: a real 60-minute run (about 27 min of burn-in at this speed).
