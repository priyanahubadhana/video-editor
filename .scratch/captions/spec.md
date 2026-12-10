# Spec: auto captions

## Problem
Creator-style videos have word-by-word captions. Today the editor only cuts pauses. Typing captions by hand takes longer than recording.

## Solution
A new step: `node src/cli.ts caption <video> [--out folder] [--words words.txt] [--fix fixes.txt]`. It listens to the video with local Whisper, groups the words into short lines, and burns them in, in the channel's brand style, with the spoken word highlighted. It also writes an .srt and the word timings.

## User stories
1. As a creator I run one command on my cut video and get a captioned copy, so I never type captions.
2. As a creator the captions look like my brand (Atkinson Hyperlegible Bold, cream pill, ink text, violet active word with lavender underline), so every video looks like my channel.
3. As a creator the word I am saying is highlighted, calmly (no pop, no bounce).
4. As a creator my channel words (Prompt to Product, AI, Claude) are spelled right, and I can add my own words and fixes.
5. As a creator "um" and "uh" don't appear.
6. As a creator a 9:16 video gets the Shorts layout (bigger, at 55% height, clear of the buttons) without asking.
7. As a creator I get an .srt to upload to YouTube and a words.json for later steps.
8. As a creator, if Whisper or its model is missing, I get one plain sentence saying what to install, not a stack trace.
9. As a creator my input video is never changed or overwritten, and nothing is written into inbox/.
10. As a creator a 10-minute video captions in a sensible time and memory.

## Implementation decisions
- Transcriber adapter `src/adapters/whisper.ts` runs a small Python script (`scripts/transcribe.py`, pywhispercpp) that prints JSON words `[{text,start,end}]`. Interpreter and model path come from env `VE_PYTHON` / `VE_WHISPER_MODEL`, defaults `python3` / `models/ggml-base.en.bin`. Audio is decoded to 16 kHz mono WAV by ffmpeg into the step's temp folder first. Tests use a fake transcriber (a script printing fixed JSON), like the fake ffmpeg.
- Domain `src/domain/words.ts`: Word, parse/validate transcriber output (boundary), filler removal, corrections, grouping into caption lines (max 3 words / 22 chars; break at `.?!` and pauses ≥ 0.30 s; each line shown ≥ 0.5 s unless the next starts sooner; lines never overlap).
- `src/render/captions-ass.ts`: brand style + lines + video size → ASS text. Layout from brand.json values copied into `src/domain/caption-style.ts` (no runtime read of /mnt). Pill = rounded-rectangle vector drawing behind each line, sized from measured text width (estimate per-char width from font metrics table, generous padding). Active word = colour override plus underline per word timing.
- `src/render/srt.ts`: lines → SRT.
- Step `src/steps/caption/` registered in the step table; uses the output-folder adapter (artifacts: `.captioned.mp4`, `.srt`, `.words.json`), never overwrite, inbox guard.
- Burn-in: ffmpeg `ass` filter with `fontsdir=assets/fonts`; video re-encoded x264 CRF 18 preset medium, audio stream copied.
- Fonts: Atkinson Hyperlegible Bold TTF + OFL licence in `assets/fonts/`.

## Testing decisions
- Unit: grouping, fillers, corrections, ASS output (positions, colours, timings), SRT.
- e2e with fake transcriber: CLI writes three files; input checksum unchanged; refuses inbox; missing python/model → exit 2 with a plain sentence.
- Real proof (verify skill journey `captions`, not in `npm test`): synthetic speech with known script → word match ≥ 90%, highlight timing within 0.15 s, caption box inside safe area (checked on rendered stills), stills saved.

## Out of scope
Filler-word cutting, painted wash pill, emoji/keyword colours, translation, captions on b-roll, speaker labels.
