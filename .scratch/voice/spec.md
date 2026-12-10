# Spec: clean voice and loudness

## Problem
Raw talking-head audio has room hiss, low rumble, harsh "s" sounds and the wrong loudness for YouTube. Studio-grade videos sound clean and sit at -14 LUFS.

## Solution
A `voice <video> [--style ...] [--out folder]` step and a stage in `edit` after cut: high-pass, denoise learned from the clip's own pauses, de-ess, gentle compression, two-pass loudness to -14 LUFS / -1 dBTP. Video stream copied.

## User stories
1. My voice sounds clean: hiss in the pauses drops by at least 8 dB.
2. Every video is at -14 LUFS with peaks under -1 dBTP, so YouTube doesn't turn it down or clip it.
3. Low rumble (desk bumps, AC) under 80 Hz is gone; "s" sounds are softer.
4. Nothing about my words changes: speech isn't cut, gated or warbled.
5. Strength follows my style or preset; I can set target loudness in a preset.
6. `edit` does it automatically, between cut and zoom.
7. Same safety: never overwrite, never write into inbox, Ctrl+C cleans up, plain errors, video untouched.

## Implementation decisions
- Domain `src/domain/voice-plan.ts`: Style voice settings + the cut list's pauses (output times) → a pure plan: filter list, the noise-learning window (longest pause ≥ 0.3 s), loudnorm targets.
- Render `src/render/voice-filter.ts`: plan → audio filter text; pass 1 measures loudnorm JSON; pass 2 applies with measured values (linear=true).
- Ffmpeg adapter: one audio reencode primitive (video copy) + loudness measure (parse loudnorm JSON on stderr at the boundary).
- Style gains `voice: { denoiseDb, targetLufs, truePeak, deess }` with defaults from extends.
- Stage in edit after cut.

## Testing decisions
- Unit: plan (noise window choice, caps, style), filter text, loudnorm JSON parsing (and junk).
- Real ffmpeg e2e on a synthetic clip with flite speech + pink noise + 50 Hz hum + loud peak: measure LUFS, TP, pause noise drop, speech kept.
- verify journey `voice`.

## Out of scope
Neural denoise, music and ducking, room reverb removal, multi-speaker levels.
