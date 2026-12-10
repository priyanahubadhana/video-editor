# Grilling: auto silence cutter (10 Dec 2026)

The owner said "use whatever you need, you decide" (chat, 09:09–09:11 UTC). Per the grilling owner's rule, every pick below is taken as the answer and logged with its worry. Q0 (which feature) was asked on a card; the owner's later "you decide" closed it on my pick.

Facts looked up (not asked): ffmpeg 6.1 is in the build machine; its `silencedetect` filter prints `silence_start: <s>` / `silence_end: <s> | silence_duration: <s>` lines on stderr; a trailing silence has a start but no end. Whisper is not installed. Node 22 runs .ts files directly.

## Round 1 (frontier: what goes in, what comes out)
- **Q1 Input.** One video file (mp4, mov, mkv, webm) with an audio track, read from anywhere, usually `inbox/`. ➡️ **(pick)** yes. Worry: a clip with no audio can't be cut; we stop with a clear message.
- **Q2 Output.** A new file in `out/` named `<name>.cut.mp4`, plus `<name>.cut.json` (the cut list) for later steps (captions, zooms). Never overwrite: if the name exists, add `-2`, `-3`. ➡️ **(pick)** yes. Worry: out/ fills up; that's the owner's call to clean.
- **Q3 Detection.** Audio level (ffmpeg silencedetect, free, no install) now; the planner takes a plain list of silences, so word timings from Whisper can feed it later. ➡️ **(pick)** level now. Worry: breaths and room noise above the threshold are kept; Whisper-based "um" removal is a later feature.

## Round 2 (frontier: how tight the cut is)
- **Q4 Styles.** Three cut styles: `calm` (cut silences ≥ 0.75 s, keep 0.20 s padding: Ali), `normal` (≥ 0.5 s, 0.12 s: default), `punchy` (≥ 0.3 s, 0.06 s: Varun / Dan). ➡️ **(pick)** yes. Worry: numbers are first guesses; tune after the owner sees real footage.
- **Q5 Noise floor.** Silence = quieter than -35 dB by default, settable. ➡️ **(pick)** yes. Worry: noisy rooms need -30; we print the setting used.
- **Q6 Padding rule.** Each kept speech part gets padding on both sides so first and last sounds aren't clipped; padded parts that touch or overlap merge into one. ➡️ **(pick)** yes.
- **Q7 Tiny bits.** Speech parts shorter than 0.15 s (before padding; corrected 10 Dec after the builder showed after-padding can never fire) are dropped (clicks, bumps). ➡️ **(pick)** yes. Worry: a very short "yes" might be lost; 0.15 s is shorter than any spoken word.
- **Q8 Nothing to cut / all silent.** No silences found: still write the output (a copy, re-encoded) and say "nothing to cut". All silent: stop with a message, write nothing. ➡️ **(pick)** yes.

## Round 3 (frontier: render quality)
- **Q9 Accuracy.** Re-encode (frame-accurate cuts, H.264 CRF 18, AAC 192k) rather than fast stream copy (cuts land on keyframes, up to 2 s off). ➡️ **(pick)** re-encode. Worry: slower, about real-time on a laptop.
- **Q10 Clicks at joins.** A 10 ms audio fade in and out at every join so cuts don't pop. ➡️ **(pick)** yes.
- **Q11 How to run it.** `node src/cli.ts cut <file> [--style calm|normal|punchy] [--noise -35]`; prints before/after length and % removed. A button app or Claude skill wraps this later. ➡️ **(pick)** yes.

## Out of the tree (later features, logged in the spec)
Um/filler and retake removal (needs Whisper), captions, zooms, b-roll, Adobe speech enhance.

Frontier empty: every branch visited.
