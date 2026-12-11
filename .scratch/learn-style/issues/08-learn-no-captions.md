# 08: Learning from videos with no captions

**Blocked by:** none
**Status:** done
Source: review of 06+07 (should-fix 2), and the open points it listed

When the reference videos have no captions, learn still borrows calm's caption look into the preset, and compare then asks for captions: a video compared against the style learned from itself scored 56 with "add captions" on 4 rows (src/measure/measures.ts NO_CAPTIONS `styleHasIt: () => true`).

- [x] A style can say "no captions" (parseStyle accepts it; built-in styles unchanged); learn writes it when the videos were measured with `absent: ['captions']`, and the report says "Captions: none"
- [x] `edit` with such a style burns no captions (the rest of the edit unchanged)
- [x] compare: a video with no captions against a style with no captions scores the caption rows as a match; a video compared against the style learned from itself scores at least 95
- [x] Mixed references (some videos zoom, some don't; some caption, some don't): the majority decides whether the style has it, and only the videos that have it give its numbers (no median of 1 and 1.25); the report says how many of how many
- [x] pictureLook counted in the time estimate (it reads the whole video a second time) — NOT NEEDED: measured, the estimate already covers it. On a 60 s 1080p synthetic clip pictureLook takes 2.9 s and the whole learn 37.5 s (0.63x the length), inside the 0.25-1x ("roughly 15 to 60 min" for 60 min of video) the estimate says; estimate and src/steps/learn/learn-step.test.ts unchanged (docs/DECISIONS.md, Ticket 08).

Follow-up: a video WITH captions against a no-captions style now differs on every caption row ("the style has no captions; this video has them", scored 0); test "scores every caption row as a difference: the style has no captions, this video has them" in src/domain/compare-style.test.ts.

Notes: the preset says `"noCaptions": true` (top level), not `"caption": "none"` (see docs/DECISIONS.md, Ticket 08).
