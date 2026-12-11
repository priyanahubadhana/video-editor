# 08: Learning from videos with no captions

**Blocked by:** none
**Status:** done (4 of 5; the time-estimate line is blocked: see below)
Source: review of 06+07 (should-fix 2), and the open points it listed

When the reference videos have no captions, learn still borrows calm's caption look into the preset, and compare then asks for captions: a video compared against the style learned from itself scored 56 with "add captions" on 4 rows (src/measure/measures.ts NO_CAPTIONS `styleHasIt: () => true`).

- [x] A style can say "no captions" (parseStyle accepts it; built-in styles unchanged); learn writes it when the videos were measured with `absent: ['captions']`, and the report says "Captions: none"
- [x] `edit` with such a style burns no captions (the rest of the edit unchanged)
- [x] compare: a video with no captions against a style with no captions scores the caption rows as a match; a video compared against the style learned from itself scores at least 95
- [x] Mixed references (some videos zoom, some don't; some caption, some don't): the majority decides whether the style has it, and only the videos that have it give its numbers (no median of 1 and 1.25); the report says how many of how many
- [ ] pictureLook counted in the time estimate (it reads the whole video a second time) — BLOCKED: src/steps/learn/learn-step.test.ts pins "this takes roughly 15 to 60 min" for 60 min of video, so any added term changes an existing test. Measured (60 s 1080p synthetic): pictureLook 2.9 s, whole learn 37.5 s (0.63x the length), inside the 0.25-1x the estimate already says. Needs the owner/lead: change that test's numbers, or call the current factors enough.

Notes: the preset says `"noCaptions": true` (top level), not `"caption": "none"` (see docs/DECISIONS.md, Ticket 08).
