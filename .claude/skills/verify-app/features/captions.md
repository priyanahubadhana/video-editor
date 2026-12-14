# Captions

`node src/cli.ts caption <clip>` listens (real Whisper), burns word captions (cream pill) into `<name>.captioned.mp4`, and saves `.srt` and `.words.json`.

## Driving it with verify.mjs
Preconditions: doctor shows Whisper module + model PASS (`pip install pywhispercpp`; `VE_PYTHON` = that python; model `models/ggml-base.en.bin`); `make-talk` done.

`VE_PYTHON=... node $V journey captions`. Checks: exit 0 and files; word match vs the known script (LCS of normalised, filler-free words) >= 90%; every speech onset (silencedetect -35 dB, 0.2 s) has a caption line coming on screen within 0.15 s (measured on decoded frames: pill appears, or many ink pixels change when one line follows another); every pill within the 5% side margins (cream pixel bounding box per frame); audio and video within 0.04 s; raw checksum. Evidence: `captions/` (`numbers.json`, `words.json`, `still-first-caption|widest-pill|last-caption.png`).

Sabotage names (each must turn its check red): `script` (word match), `onset` (timing, shifts onsets 0.5 s), `safe-area` (band 40-60%).

## Gotchas
- Whisper hears "raw clip" as "rock lip": 95% match is normal on the flite voice.
- Proof run 10 Dec: the last line (`Thanks for watching.`) came on 0.175-0.295 s (varies by run) after its first spoken word, so the 0.15 s check FAILS on this machine. Cause seen in words.json: Whisper stretched `disappear.` across the 1.4 s gap and fit-words kept it (the word touches two speech parts), so the next line starts late. A real finding, not a journey fault.
