# CLAUDE.md — Video editor

## Goal
A few-click editor that turns raw talking-head footage into a creator-style video (fast cuts, word captions, punch-in zooms, b-roll, clean audio, shorts) plus a one-click thumbnail. Styles in the spirit of Ali Abdaal, Varun Mayya, Dan Martell and Matt Pocock; never copy their assets. Draft product spec: docs/SPEC-draft.md.

## Message format
Start every message to the owner with **Status:**, **Time left:** (measured, estimate or not known yet) and **Needs you:** (no, or yes + what). Plain, simple words. The owner talks by voice and steps away: keep it short.

## Never-ever rules (guarded by .claude/hooks; proven by `node scripts/sandbox/attack-hooks.mjs`)
1. Never weaken, skip or delete a test. Fix the code, or stop and report.
2. Never put secrets in code (secret-scan hook).
3. Never lose work or data. Raw footage in `inbox/` is the owner's original: read it, never overwrite, move or delete it. Outputs go to `out/`.
4. Ask the owner before spending money, using logins or connectors that act for them (Adobe, Google Drive writes), or anything that could lose data.
5. Never push to main. Work on a branch, small commits, pull request to main.
6. Never change an approved picture (docs/design/approved-pictures.txt).
7. Never switch the guards off or around them (no --no-verify, no hooksPath change, no disableAllHooks).

## How we work
- Flow: /grill-with-docs (ONE question at a time, my pick first; "you decide" = take the pick and log it in docs/DECISIONS.md) → /to-spec → /to-tickets → one `builder` per ticket with /tdd (one test, see it fail, make it pass) → full test suite after each merge → /mp-code-review → /thermos before calling it done → /retro.
- When the owner is away during a build: don't stop; take the safest option and log it in docs/DECISIONS.md.
- Proof before "done": the test run, the rendered file, or a screenshot.
- Run only one render or heavy build at a time.

## Commands
- `npm test` (vitest, all tests), `npx vitest run <file>` (one file), `npm run typecheck`, `npm run check` (both).
- Install the push guard once per clone: `git config core.hooksPath .githooks`.

## Agent skills

### Issue tracker
Local markdown under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels
The five default roles: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs
Single-context: `GLOSSARY.md` and decisions in `docs/DECISIONS.md` (one home for decisions; no separate docs/adr/). See `docs/agents/domain.md`.
