# Spec: one-click thumbnails

## Problem
Making a thumbnail means picking a frame, cutting out the face, and laying out a big title in the brand look by hand in Photoshop.

## Solution
`node src/cli.ts thumb <video> [--title "…"] [--out folder]` makes three 1280x720 thumbnails in the "Prompt to Product" brand look from the video itself, plus a check picture. `edit --thumbnails` does it after an edit. Everything runs locally and free.

## User stories
1. As a creator, I get a thumbnail from my footage in one command, so I skip Photoshop.
2. As a creator, I get 3 variants, so I can A/B test.
3. As a creator, the thumbnails follow my brand kit (colours, Caveat lettering, painted boxes, face on a wash, time-stamp corner clear), so every video matches.
4. As a creator, I can give the title; without one I still get a sensible one from my words.
5. As a creator, I see all three on a white page and at phone size, so I know they read on YouTube.

## Decisions (grilling.md Q1–Q8)
- Modules: `FramePicker` (frames + face boxes → ranked picks; pure scoring), `Cutout` (adapter: Python MediaPipe, mask PNG), `ThumbLayout` (pure: title, picks, variant → SVG string, using the brand art code), `Rasteriser` (adapter: resvg with brand fonts), `thumb` step.
- Pure seams to test without pixels: scoring and picking, title choice and fitting, layout geometry (title box inside the left area, cutout on the right, 140x60 bottom-right clear).
- Models: MediaPipe blaze_face_short_range and selfie_segmenter (Apache-2.0) fetched once into models/ (git-ignored), like Whisper's.
- Brand assets copied into assets/brand/ (the owner's own kit, OFL fonts) with their licence.

## Testing
- Unit: scoring, picking 3 s apart, title fallback and refusals, fit-to-box, layout rules (clear corner, inside canvas, contrast of text on box ≥ 4.5:1).
- e2e: synthetic clip (lavfi + a drawn face-like test picture is not a face: use a free-licence portrait still, or skip face and test the no-face path), real MediaPipe run when the model is present; output size 1280x720, under 2 MB, corner clear (pixels), raw clip unchanged.
- Verify journey `thumb` with a --sabotage.

## Out of scope
Adobe polish, expression scoring, A/B upload to YouTube (needs a login), mascot.
