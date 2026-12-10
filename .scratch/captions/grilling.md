# Grilling: auto captions (10 Dec 2026)

Owner is away ("make complete project, full permission"), so each question took Claude's pick; all logged in docs/DECISIONS.md. Facts were checked first (see "Facts").

## Facts checked
- whisper.cpp `base.en` model (148 MB) downloads from huggingface.co (owner allowed the host, 10 Dec). Python package `pywhispercpp` installs from PyPI with no build step.
- On the 20.45 s test clip: 39 words in 1.2 s on 4 CPU cores, word times within ~0.1 s. Without a vocabulary prompt "AI" came out as "i."; with the prompt "Prompt to Product. AI, Claude, prompts." it was right. Only remaining slip: "the prompt" heard as "a prompt" (synthetic voice).
- ffmpeg 6.1 here has libass, fontconfig, freetype, harfbuzz, fribidi.
- Brand kit (/mnt/project-files/brand-kit/brand.json): captions Atkinson Hyperlegible Bold; 16:9 size 72 px at 83% height, cream pill #F7F0E1, ink text #1B1F2E, active word violet #3A3566 with lavender (#D9CCF4) underline; 9:16 size 96 px at 55% height, keep x between 110 and 830 px. Fonts are OFL and in brand-kit/src.
- Taste (brand-kit/TASTE.md): calm, nothing jumps or jitters; reject techy/cold looks; soft rounded shapes.

## Q1. Where do the words come from? → **local Whisper (whisper.cpp base.en via pywhispercpp)** (my pick)
Free, offline, private, word timings. Worry: Python is a second runtime to install on Windows. Kept behind one adapter so a whisper.cpp .exe can replace it.

## Q2. Transcribe the raw clip or the cut video? → **the video being captioned (normally the cut output)** (my pick)
Simplest and always in sync, no time remapping. Worry: filler-word cutting later will want a raw transcript; that is a later feature.

## Q3. How are captions drawn? → **an ASS subtitle file burned in by ffmpeg/libass, pill drawn as a rounded vector shape** (my pick)
One pass, sharp text, no extra tools. Worry: a flat pill is less "hand-painted" than the brand frames; a painted wash pill (PNG overlay) is a later upgrade.

## Q4. How many words on screen? → **one line, at most 3 words or 22 characters; break at sentence ends and pauses ≥ 0.30 s** (my pick)
The fast creator style; easy to read on phones. Worry: calm style might want longer lines; it is a setting.

## Q5. Highlight? → **the word being spoken turns violet with a lavender underline; no pop or bounce** (my pick)
Matches brand and "nothing jumps". Worry: none.

## Q6. Filler words (um, uh)? → **left out of captions** (my pick)
Worry: a real "uh" used on purpose disappears; rare.

## Q7. Wrong words? → **a vocabulary list (brand.json terms + optional words.txt) is passed to Whisper, and a corrections file (wrong → right) is applied after** (my pick)
Worry: none.

## Q8. What files come out? → **captioned video, .srt (for YouTube upload), and words.json (for later steps)** (my pick)

## Q9. 16:9 and 9:16? → **picked from the video's shape automatically, using the brand layout for each** (my pick)

## Q10. How do we prove it? → **word match ≥ 90% against the known script; each highlighted word on screen within 0.15 s of when it is spoken; text never outside the safe area; raw untouched** (my pick)
