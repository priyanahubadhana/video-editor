# Decisions

One line each: date · decision · who (owner / Claude pick) · the case against.

## Decisions to review
- 10 Dec 2026 · Captions ticket 01 keeps the vector pill the builder added early; ticket 02 keeps width-fit and highlight · reviewer asked for it to be logged · worry: ticket 01 now carries part of ticket 02's look.
- 10 Dec 2026 · Captions Q1–Q10 taken on Claude's picks while the owner is away (.scratch/captions/grilling.md): local Whisper base.en via pywhispercpp; caption the cut video directly; ASS burn-in with a vector pill; max 3 words; calm violet highlight; fillers hidden; vocabulary + fixes file; mp4 + srt + words.json; layout from video shape · Claude pick · worry: Python becomes a second install on Windows; flat pill is less hand-painted than the brand frames.
- 10 Dec 2026 · Push guard checks only the newest commit of each pushed branch, so test-first red commits can be pushed. The attack scenario "tip marker does not cover a bad commit below it" was replaced by three tip scenarios (red below green passes; red tip blocked; marker below never covers the tip) · **owner's choice** ("choose recommended option… note for audit", 10 Dec 19:19 IST) · worry: a broken commit in the middle of a branch can now reach GitHub; merges still run the full suite.
- 10 Dec 2026 · Silence cutter: Q1–Q11 taken on Claude's picks after the owner's "you decide" (.scratch/silence-cutter/grilling.md) · Claude pick · worry: cut-style numbers are first guesses until tested on the owner's real footage.
- 10 Dec 2026 · Adobe connector moved from deny to ask in .claude/settings.json · Claude pick · worry: a builder could now ask to use paid Adobe actions; the ask prompt is the guard.
- 10 Dec 2026 · The repo was empty, so the first pushed branch (workflow-setup) becomes GitHub's default branch; main is only local until the owner says how to create it · Claude pick · worry: a PR needs main on GitHub.
- 10 Dec 2026 · Tiny-bit drop (0.15 s) is measured on the raw speech part before padding, not after: with 0.06–0.20 s padding every part is ≥ 0.27 s after padding, so the spec's rule could never fire · builder found, reviewer agreed · worry: a real 0.12 s word ("a") could be dropped; watch on real footage.
- 10 Dec 2026 · Ticket 03: new `--out <folder>` flag; a file ffprobe can't read exits 2 (tool failed) not 1; "inside inbox" = any path segment named inbox, any case, after following symlinks · builder pick, reviewer agreed if logged · worry: a folder that only happens to be called "inbox" elsewhere is refused.
- 10 Dec 2026 · Joins use a 10 ms linear fade out + fade in (a 20 ms dip in room tone), not a crossfade · spec pick · worry: under music a dip may be audible; crossfade or `curve=qsin` is the studio-grade upgrade, ticket for later.
- 10 Dec 2026 · /mp-code-review: console output in src/cli.ts stays (it is the CLI's product output), won't fix · Claude pick · worry: none.
- 10 Dec 2026 · Ticket 07: e2e parsing cases are kept alongside the new parse-args unit tests (safer; slower suite) · Claude pick after review · worry: suite time grows; trim when it passes 2 minutes.
