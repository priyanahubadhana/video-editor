# Workflow test log (video editor, from 10 Dec 2026)

How the copied skill workflow performed here, for the owner to improve the original. The original in learning-notes is never changed. Every change to the copy is listed under "Changes to the copy".

Format: step · what happened · problem → fix → did it work · severity (high / medium / low).

## Changes to the copy (vs learning-notes sandbox/obsidian-hybrid-night-test @ ae008dd)
- Removed skills: verify, add-plugin (owner's instruction).
- .claude/settings.json: allow list rewritten for npm/vitest/tsc/ffmpeg; Adobe moved deny → ask; Learning Notes connector names (mcp__claude_ai_*, mcp__learning-notes) removed; Drive writes stay ask.
- .claude/hooks/guard-tests.mjs: vitest `retry`, `testTimeout`, `hookTimeout` now count as weakening; message points at CLAUDE.md.
- .claude/hooks/guard-rules.mjs: new rule 3 lines: inbox/ (raw footage) can't be written by ffmpeg, cp, redirects, Edit/Write, or deleted/moved.
- .claude/hooks/push-guard-noverify.mjs: install path is `.githooks` (was a Windows path C:/Users/pc/...).
- .githooks/pre-push: new; blocks pushes to main, runs typecheck and tests.
- .claude/agents/builder.md, reviewer.md, phase-manager.md: rewritten for this project (architecture lines, test commands); thermo agents unchanged.
- scripts/sandbox/attack-hooks.mjs: paths renamed to this project; 13 attacks added (vitest names, raw footage, push variants). Score 56/56.
- docs/agents/domain.md: decisions live in docs/DECISIONS.md, not docs/adr/.

## Findings

### Setup
- Attack test on the first copy: 48/51 · problem: guard-tests knew Playwright's `retries` and `timeout` but not vitest's `retry`/`testTimeout`, so a test could be made "pass by waiting longer" → added the names → 51/51 · medium (any non-Playwright project would hit it).
- Attack test: nothing protected source files the product depends on (here: raw footage) · → project rule in guard-rules for inbox/ → blocked, normal ffmpeg to out/ allowed · medium (the guard set has no "project's precious data" slot; suggest a `docs/protected-paths.txt` like approved-pictures.txt).
- push-guard-noverify.mjs hard-codes `C:/Users/pc/Downloads/learning-notes/.githooks` as the allowed install command · low (only the install line; the night log also saw the Windows path in .githooks/pre-push).
- .githooks/pre-push was not in the HOW-TO copy list (section 5 step 1), but push-guard-noverify.mjs guards it · medium: following the list exactly leaves a guard that protects nothing. Added our own.
- The pre-push guard (typecheck + tests) fails on a brand-new repo with no tests ("No test files found"), so the very first push is blocked until the first test exists · low · noted, not worked around (no `passWithNoTests`, that would hide deleted tests).
- The new repo was empty, so pushing only workflow-setup makes it GitHub's default branch, and there is no main to open a PR against without pushing main once · medium: "never push to main" needs a "first commit of a new repo" exception the owner approves.
- deny list blocks mcp__Notion entirely; fine for builders, but the coordinator/product may want Notion later · low.

### Skills switching on (R3 switches)
- In this session, Claude Code listed 64 skills; grill-with-docs, to-spec, to-tickets, implement are "by name only" and not listed, so I read them from disk · low (same as night test S02).

### Grilling
- grilling's owner line (one question at a time; "you decide" = pick and log) worked as written; the owner said "use whatever you need", so all 11 picks were logged in .scratch/silence-cutter/grilling.md and docs/DECISIONS.md · works.
- grilling says "dispatch a sub-agent to find facts". For 3 small facts (ffmpeg version, silencedetect output, Node TS support) a sub-agent would cost more than the facts; I looked them up directly · low: suggest "sub-agent when the lookup is more than a few commands".

### Spec and tickets
- /to-spec's owner line demands a "Builds on" line and a "Design and quality check (template v2, docs/features/_TEMPLATE.md)"; that template and the "analyze gate" are Learning Notes things that don't exist here · medium: the copy carries Learning Notes local lines into every project. Kept "Builds on"; skipped the template v2 check and logged it.
- /to-spec "Check with the user that these seams match": skipped per "you decide"; seams written in the spec · works.
- /to-tickets "Quiz the user … iterate until approved": same · works with the owner's rule.
- /to-tickets puts `Status: ready-for-agent` in each ticket while the Learning Notes CLAUDE.md said statuses are set by programs; here no such rule exists, so it is fine · n/a.
