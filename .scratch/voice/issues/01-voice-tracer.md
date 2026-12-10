# 01: Tracer: voice step makes -14 LUFS clean audio

**Blocked by:** none
**Status:** ready-for-agent

- [ ] Plan from Style + cut list pauses; noise window = longest pause ≥ 0.3 s (none → denoise without learning, said in summary)
- [ ] High-pass 80 Hz, afftdn (learned noise), deesser, acompressor 3:1, two-pass loudnorm -14 LUFS / -1 dBTP / LRA 11
- [ ] Video copied bit-exact; audio AAC 192k; A/V durations equal
- [ ] Measured on a synthetic noisy clip: LUFS within ±0.5, TP ≤ -1.0, pause noise ≥ 8 dB lower, loud speech windows kept ≥ 99%
- [ ] Output adapter (produce), inbox guard, never overwrite, Ctrl+C, plain errors (bad loudnorm output → exit 2 plain)
