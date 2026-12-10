# R1: review bug fixes (mp-code-review + thermos)

**Blocked by:** none
**Status:** ready-for-agent
Source: mp-code-review.md, thermos.md in this folder.

- [ ] Push decided per part, then merged: never an eased move across a join; only parts > 6 s push (spec #3)
- [ ] Zoom filter uses perspective's own `enable` timeline; no split/overlay; measure 4K speed before/after
- [ ] parseWords: collapse whitespace runs to one space, reject control characters (an injected newline can't make an ASS line)
- [ ] --words prompt reaches Python via stdin or a temp file, not argv; cap total length; correct error if it fails
- [ ] Stale captions-*/zoom-* temp folders older than 1 day removed at startup (only ours, by prefix, in the OS temp dir)
- [ ] Zoom finds `<base>.cut.json` next to a renamed video, as the spec says
- [ ] No `as` casts in fixes.ts / caption-lines.ts (narrow properly)
- [ ] Rename ZoomSegment/segments to the glossary's words (e.g. ZoomStretch/stretches); add Word, Caption line, Fix, Zoom plan, Focus, Strength, Push to GLOSSARY.md
- [ ] DECISIONS: the 0.3 s hold wins over the 0.5 s minimum; edit's --words/--fix; 'prompts' channel term; <base>.edited.json
