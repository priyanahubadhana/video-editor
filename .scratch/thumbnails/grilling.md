# Grilling: one-click thumbnails (11 Dec 2026)

Owner's ask: "one-click thumbnails" in the creator style (spec user stories 9 and 10: one click from my footage, 2–3 variants to A/B test). Owner away with full permission: Claude's picks, logged in docs/DECISIONS.md "Decisions to review". The brand kit (brand.json, TASTE.md, kit.js thumbnail templates) is the owner's own approved look.

## Facts checked
- Brand kit rules: 1280x720; 3–4 words max, Caveat Bold 116–128px inside a painted pastel box; face cutout on the right on a lavender or pink watercolour wash (cream alone vanishes on YouTube's white page); bottom-right 140x60 clear for the time stamp; optional mascot bottom-left. Templates: final/thumbnail-template-1.png and -2.png; drawing code art.js / kit.js (SVG: brush, wash, paper grain, hand letters).
- Fonts are in brand-kit/src (Caveat Bold, Atkinson Hyperlegible, Patrick Hand, Fraunces, Literata), all OFL.
- Free local models reachable: MediaPipe face detector (blaze_face_short_range) and selfie segmenter, Apache-2.0, ~250 KB each from storage.googleapis.com; pip installs mediapipe. npm installs @resvg/resvg-js (SVG to PNG with our fonts, no browser).
- Adobe image tools (remove background, auto tone) act through the owner's Adobe login: CLAUDE.md rule 4 says ask first.

## Q1. Where does it run? → **locally and free: ffmpeg + MediaPipe (Python, same venv as Whisper) + resvg; Adobe stays an optional later step that asks first** (my pick)
Worry: MediaPipe's cutout is softer on hair than Adobe's; good enough at thumbnail size, Adobe can be a later "polish" option.

## Q2. Which frame? → **sample the video every 0.5 s; keep frames with one clear face; score = face size × sharpness × eyes-level/centred × not mid-blink/blur; pick the top 3 at least 3 s apart** (my pick)
Worry: "expressive face" (surprise, big smile) is taste; the score ranks clarity first. Expression can come later from the owner's 👍/👎.

## Q3. Cutout → **selfie segmenter mask, feathered 2 px, with a thin cream outline (the hand-cut sticker look of the brand); no face found → the frame itself, cropped to the face area, in a painted frame** (my pick)

## Q4. Title words → **`--title "…"` (the Claude skill writes it from the transcript: the one-click AI part, no API key); without it, the 3 most-said content words from the transcript, in spoken order; refuse more than 4 words or a line over 14 characters with a plain sentence** (my pick)
Worry: the fallback title is plain; the skill's title is the real one.

## Q5. Layout → **the brand templates: title in a painted pastel box on the left (2 lines max, Caveat Bold 116–128px, shrinks to fit), cutout on the right on a lavender/pink wash, bottom-right 140x60 kept clear, drawn with the brand kit's own art code** (my pick)

## Q6. Variants → **3: lavender wash + frame 1, pink wash + frame 2, template 2 layout (two boxes) + frame 3** (my pick)

## Q7. Output and proof → **out/<name>.thumb-1..3.png (1280x720, under 2 MB, YouTube's limit) plus out/<name>.thumbs-check.png: all three on a white page and at phone size (the brand's own check picture)** (my pick)

## Q8. Command → **`node src/cli.ts thumb <video> [--title "…"] [--out folder]`, and `edit --thumbnails` runs it on the edited video** (my pick)
