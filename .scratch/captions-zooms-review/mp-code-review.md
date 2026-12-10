# /mp-code-review: captions + zooms (fixed point 792d537 → 5fe436d), 10 Dec 2026

## Standards (Opus sub-agent)
Hard:
1. caption-command.ts does file work itself (mkdtempSync, writeFileSync .ass, rmSync) — side effects belong behind an adapter (builder.md architecture lines).
2. `as` casts without validation: fixes.ts (`words[at] as Word`, `matched[k] as Word`), caption-lines.ts (`current[current.length-1] as Word`).
3. Glossary "avoid: segment": zoom-plan.ts `ZoomSegment`, `segments`. New terms (Word, Caption line, Fix, Zoom plan, Focus, Strength) missing from GLOSSARY.md.
4. Positional string args (borderline): badLine, readUserFile, Ffmpeg.burnSubtitles (4 strings).
Judgement: duplicated `round` (fit-words, fixes); punctuation regex copied in captions-ass vs words.ts edges(); assColour replace inline twice; stretches(line) computed twice; "--out needs a folder" message copied 3x; trimmed note added by hand in 3 summaries; `files.artifacts['mp4']` + "should never happen" throw in 4 commands (type too loose); trimNote one-caller wrapper; style as string/Map (should be a union); NOT_MADE_YET fake path in edit-step; optional-field copying data clumps; buildAss 40-line closure.

## Spec (Opus sub-agent)
Missing/partial:
1. No verify journeys for captions or zooms (both specs ask); ticket boxes unticked; one-click total time not recorded in the ticket.
2. Zoom finds only `<video base>.json`, not `<base>.cut.json` next to a renamed video.
Looks wrong:
3. Push decided per merged segment, not per part: a 7 s part + 0.5 s part pushes across the join (eased move over a hard cut); 5.5 s + 0.8 s pushes though no part > 6 s.
4. Caption 0.3 s hold cap vs spec's "each line ≥ 0.5 s unless next starts sooner": conflict not logged.
Scope creep (fine, log): edit --words/--fix; 'prompts' in channel terms; <base>.edited.json.

Totals: Standards 4 hard + ~12 judgement; Spec 2 missing, 2 wrong, 3 unlogged extras. Worst: Standards #1 (step doing file I/O); Spec #3 (push across a cut).
