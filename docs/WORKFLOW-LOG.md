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

### Build, ticket 01 (tracer), builder = Sonnet, reviewer = Opus
- **High (setup):** `subagent_type: "builder"` is not found: custom agents in .claude/agents only register when Claude Code opens at the repo root (same as the night test's /thermos finding). The repo was registered mid-session, which loads skills but not agents. Worked around: general agents told to read builder.md / reviewer.md. Suggest HOW-TO-USE adds "open Claude Code at the repo root, or the agents don't exist".
- Ticket 01 result: 6/6 acceptance lines, red/green commit pairs, 8 tests, ~2 min, ~80K tokens. Builder skipped builder.md's "10-line plan in the first commit" (ticket touched ~10 files) and wrote 2 tests in one step (horizontal) · medium: same /tdd slip as the night test (5 of 8 tickets). The "plan in first commit" rule clashes with "first commit is the red test".
- Builder: "the first red of each file is just 'module not found', which proves little" · low: /tdd could say "make the first red fail on an assertion (stub the module), not on an import".
- Reviewer: **PASS with 3 fixes; it ran the real CLI outside the repo and found a real sync bug** (clip with audio longer than video: output video 4.72 s vs audio 5.23 s). No test would have found it; the ticket didn't ask for that case. → evidence for "reviewers should do one real run", which reviewer.md doesn't say.
- Reviewer friction: "every finding ends somewhere", but a read-only reviewer can't write DECISIONS.md or tickets; reviewer.md should say the manager records them · medium. FAIL isn't defined for "real bug found by a run" · medium. 250 words too tight with friction notes · low.
- Fix round: 5/5 fixed, red first each, 18 tests, ~1 min. Builder: "the clamp test passed by accident until I picked 6.03 s" (good: it noticed a test that couldn't fail).
- **High (lost work risk):** builder and manager share one working copy. My uncommitted edit to ticket 03 was swept into the builder's branch commit even though the brief said "don't touch .scratch/", then conflicted at merge. Nothing lost this time (I resolved it), but the method has no rule for this. → fix: each builder gets its own `git worktree` (pstack's implement-spec does this), or the manager commits before starting a builder. Applying the second now.
- Merge gate: full suite 18/18, typecheck clean after merging 01.
