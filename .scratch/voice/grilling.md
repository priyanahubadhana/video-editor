# Grilling: clean voice and loudness (10–11 Dec 2026)

Owner away with full permission: Claude's picks, logged in docs/DECISIONS.md.

## Facts checked
- ffmpeg 6.1 here has loudnorm (EBU R128, two-pass), afftdn (FFT denoise; can learn the noise from a chosen stretch), anlmdn, highpass, deesser, acompressor, alimiter, agate, equalizer, speechnorm. arnndn needs an RNNoise model file from GitHub (blocked here). DeepFilterNet is on PyPI but needs torch and model weights from GitHub releases (blocked): not now.
- YouTube plays back at about -14 LUFS; peaks should stay under -1 dBTP so encoding doesn't clip.
- The cut step already knows exactly where the pauses (room tone) are.

## Q1. Where in the pipeline? → **right after the cut, before zoom and captions** (my pick)
Cleaner audio also helps Whisper. Worry: none.

## Q2. Which tools? → **ffmpeg only: high-pass 80 Hz → denoise (afftdn, noise learned from the clip's own pauses) → de-ess → gentle compression (3:1, slow attack) → loudness -14 LUFS / -1 dBTP (two-pass loudnorm)** (my pick)
Free, offline, Windows-safe. Worry: afftdn is weaker than a neural denoiser; a neural one is a later ticket when its model can be downloaded.

## Q3. How strong is the denoise? → **from the style: calm 10 dB, normal 12 dB, punchy 12 dB; never more than 20 dB (voices go watery)** (my pick)

## Q4. Target loudness? → **-14 LUFS integrated, -1 dBTP, LRA ≤ 11** (my pick); a preset can set it.

## Q5. Video? → **copied untouched; only audio is re-encoded (AAC 192 kb/s)** (my pick)

## Q6. Proof? → **measured: integrated loudness within ±0.5 LU of target, true peak ≤ -1.0 dBTP, room-tone level in pauses at least 8 dB lower, speech loud windows kept ≥ 99%, A/V durations equal; a listening still (waveform + spectrogram before/after)** (my pick)
