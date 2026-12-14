# Video editor workflow lessons, sorted against the approved answers (14 Dec 2026)

Sources: `docs/WORKFLOW-REPORT.md` (8 suggestions) and `docs/WORKFLOW-LOG.md` (the rest), on branch `workflow-setup`. "Approved answers" means the conflict audit README "Owner's answers" in learning-notes (branch `claude/universal-plugin-home`, from `claude/handoff-conflicts-audit-yg7ocb`). By the owner's rule (13 Dec), a lesson that follows from an approved answer is settled without a new yes and names the answer it rests on; a lesson that adds to an answer waits for the owner.

## Covered by approved answers (no question)

1. **Replay the guards at merge, because hooks are not live in cloud or mid-session sessions.** Covered: lesson 2 (the push guard also runs in the cloud), Point 6 (full set in GitHub Actions on every push, Stop hook), night-test finding 2 (Claude Code opened at the repo root), and the plugin decision of 14 Dec (plugin hooks load wherever the plugin is on). Detail for the rule book: the GitHub Actions run also runs the guard replay.
2. **/tdd: a test that is green at once is broken on purpose, seen red, restored.** Covered: Point 3 (the reviewer checks each test fails for the right reason, break-the-behaviour-it-must-fail) and night-test finding 8.
3. **First red must fail on an assertion, not on "module not found".** Covered: Point 3 ("fails for the right reason").
4. **Builders in their own worktree, by a tested script; one heavy build at a time.** Covered: D11 (one merged build skill, builder limit starts at three and moves by measurement; pstack implement-spec worktrees), night-test finding 10.
5. **"Plan in the first commit" clashes with "the first commit is the red test".** Covered: D11 (builder.md is rewritten in the D11 design).
6. **Push check blocks test-first red commits.** Settled in this project on 10 Dec (owner's card: check only the newest commit, docs/DECISIONS.md line 91). In learning-notes, Point 6 runs the checks at the end of the ticket (Stop hook), so red steps are not blocked. The report's "waiting on your card" line is out of date.
7. **verify-app vs verify double name, dead links.** Fixed in the skills on 13 Dec (commit 21ac4c2). Still to do here: this project keeps `.claude/skills/verify/` at the repo root, which shadows Claude Code's built-in /verify (owner's rule, 13 Dec). Fixed when the plugin replaces this copy (rename to `verify-app`).
8. **Custom agents (builder, reviewer) do not load when the repo is added mid-session.** Covered: night-test finding 2.
9. **The reviewer does one real run of the product.** Covered: Point 6 (real-app check by someone who did not write the code) and Part 3 follow-up (/verify then /verify-app on every ticket, proof in every report).
10. **Measure the rendered file, not the numbers the code meant to produce; fakes with tidy data hide real input.** Covered: pstack principle-prove-it-works (Point 6) and Part 3's real-journey check on every ticket.
11. **A read-only reviewer cannot record findings; the manager records them; define FAIL for a real bug found by a run.** Covered: night-test finding 15 (every review item ends in Issues, IDEAS or "Decisions to review") and the D11 reviewer design.
12. **Learning Notes lines (template v2, analyze gate, Windows paths, connector names, the HOW-TO copy list) travel into every project.** Covered: the plugin decision of 14 Dec (universal pieces in the plugin, project pieces stay in each project) and lesson 2 (Windows path).
13. **A counter for "one new test per red commit".** Declined by the approved answer: night-test finding 8 (no commit-order check; the reviewer checks).
14. **Builders edit guard files with Python through Bash because Edit is blocked.** Covered: Pending item 3 (Bash matcher so the guards see shell edits) and rule 7 (lock on guard files).
15. **Two features merged without their own per-ticket reviewer (manager's call).** Covered: Point 2a (the reviewer checks every ticket). This project broke the approved rule; the plugin copy carries it.
16. **Guard false positive: `fit (` inside a test title.** A bug, not a rule: fix the pattern (`^\s*fit\s*\(`), by finding 15 a GitHub issue.
17. **Flaky 5-second timeouts; make the punch-in search cheaper, not the timeout longer.** Project work, not workflow (already a ticket: learn-style 07).

## Still open: adds to an approved answer (needs the owner; A moved to covered on 14 Dec)

A. **Weakened tests and when a test may change: covered (owner, 14 Dec: "many things were already answered").** R2 rule 1 (never weaken; a change goes through the guard's `test-guard-reason:` channel, checked by the reviewer); D10 (an inside-wiring test may be rewritten or removed after a deepening, one line in the "removed tests" list, checked at every retro; tests of what the user sees are never removed); Point 3 (the reviewer checks every test is never bent to fit wrong code and never loosened; a test the reviewer added or approved is not changed by the builder without the reviewer's look, the D4 hook); Point 5 (no owner stops during a build, so the three night stops should not have happened: take the safe option and log it); Point 6 (nothing merges without green CI). Only the mechanism of the D4 hook is left, already a small yes (Pending item 3). Note for that round, from the 14 Dec research: a local hook did not fire in this project's cloud sessions, so a CI version is stronger: GitHub Actions also runs main's own test files and helpers over the branch's code ("clean-checkout CI"), which the builder cannot edit. Mutation testing (StrykerJS, incremental) is a later idea, only if weak new tests keep passing the reviewer.
B. **Every ticket review asks: real size, Windows, interrupted, foreign inputs (not only our own renders).** /thermos found these at the end; per-ticket reviews never asked. Adds to the reviewer; like night-test lesson 3, its place is the D11 design (on hold).
C. **A second agent attacks the guards.** The builder's own attack list missed 11 bypasses; a second agent found them. Adds a step.
D. **A "precious data" slot in the guards** (`docs/protected-paths.txt`, like approved-pictures.txt), so each project names files no tool may write (here: raw footage in `inbox/`). Fits the plugin planning: the guard lives in the plugin, the list in each project.
E. **A new repo's first push.** "Never push to main" has no way to create main in an empty repo. Fits the plugin planning (project setup step, owner approves once).
F. **Grilling's fact look-ups:** a sub-agent only when the look-up is more than a few commands. Small; check Matt's grilling and pstack guard-the-context-window before asking.

## Video editor's own waiting items

- The push-check card: answered 10 Dec (item 6 above).
- The three test cards (one-pass edit tests, voice test input, learn report wording): answered by A's approved answers (Point 5: no stop; Point 3 and D10: when a test may change). They need no owner answer; the tickets resume under those rules.
- The draft spec's six early questions: 1, 3, 4 and 5 are settled by what was built (a Claude skill and CLI on the PC, a repo, free tools installed); 2 (how the owner records) and 6 (brand name, colours, font, logo) are still open.
