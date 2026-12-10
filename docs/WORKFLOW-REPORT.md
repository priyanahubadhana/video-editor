# Workflow report: building the video editor with your skill set

10 Dec 2026. Plain words. Full detail is in docs/WORKFLOW-LOG.md; every choice I made for you is in docs/DECISIONS.md.

## What got built

Feature 1, the **silence cutter**: you drop a talking clip in, it finds the pauses and cuts them out, in three styles (calm, normal, punchy). It never touches your original clip.

Proof on a 20.45 s speech clip (picture: `proof/silence-cutter-proof.png` in project files):

| Style  | Length after | Speech kept | Sound in sync |
|--------|--------------|-------------|---------------|
| Calm   | 11.98 s      | 99–100%     | yes, to the ms |
| Normal | 11.18 s      | 99–100%     | yes |
| Punchy | 10.48 s      | 99–100%     | yes |

- 112 tests, all passing. Type check clean.
- 2 minutes of 1080p now needs 382 MB of memory (was 9.5 GB).
- Your raw clip's checksum is the same before and after every run.
- Project `verify` skill made and proven once (one command checks all three styles and saves evidence).

## What worked well

1. **Grill → spec → tickets.** Eleven questions, one at a time, picks logged. The spec held up; when a builder found a rule in it that could never fire, the process corrected the spec itself.
2. **Test-first builders.** Every ticket built red then green. When a test passed at once, builders broke the code on purpose to prove the test could fail.
3. **/thermos was the best step, again.** It found what no other review found: memory blow-up at real size, a Windows command-line overflow at ~150 cuts, Ctrl+C leaving a half video, 30+ ways round the guards.
4. **A reviewer doing one real run.** Most real bugs (sound drifting 20 ms late after 12 cuts, writing into your inbox through a shortcut folder) were found only by actually running it.
5. **Separate worktrees** let two builders work at once with zero merge conflicts.

## What broke, and what I did (problem → fix → did it work)

1. **Guards weren't switched on in this session** (hooks only load when Claude starts in the repo). → Built `replay-guards.mjs`, which re-checks every branch at merge. → Yes: it caught a real sleep-loop in a test.
2. **A builder swept my unsaved edit into its commit.** → One worktree per builder. → Yes, no repeat.
3. **A shortcut folder got committed by mistake** (.gitignore pattern with a trailing slash). → Fixed the pattern. → Yes.
4. **The guard list could be dodged 11+ ways** (Windows paths, `INBOX` in capitals, git aliases, short flags). → Two rounds of fixes, a second agent attacking. → Yes: 144 of 144 attacks stopped (on branch t08-guards).
5. **The new push-check blocks test-first work.** It tests every commit, and a test-first "red" commit fails on purpose. → My fix (check only the newest commit) was stopped by the safety check because it loosens a guard. → **Waiting on your card.** Not merged.
6. **Free test videos blocked by the network.** → Made synthetic speech with ffmpeg's built-in voice. → Works, but see weak spot 2.

## Weak spots still open

1. Push-check card (above).
2. Synthetic speech pads every sentence the same, so all three styles cut the same 6 places. **A real clip of you talking** is the next real test. Put one in `inbox/` and run the verify skill.
3. Windows itself is untested (paths, read-only inbox, Ctrl+C). Everything ran on Linux.
4. Progress output sometimes skips a line ("part 5 of 6"). Cosmetic.

## Changes I suggest for your original workflow (learning-notes, not touched)

1. Add the replay-guards step to every merge (cloud sessions often have no live hooks).
2. Add to `/tdd`: "if the new test is green at once, break the code, see red, restore, and say so."
3. Give builders their own worktree, by a tested script, not hand steps.
4. Add three questions to every ticket review: *what happens at real size, on Windows, when interrupted?*
5. Have a second agent attack the guards; the builder's own attack list missed 11 holes.
6. Decide the push-check rule for red commits (your card) and write it into builder.md.
7. Fix the verify skill's double name (`verify-app` vs `verify`) and its dead links.
8. Custom agent types (builder, reviewer) don't load if the repo is added mid-session; note it in HOW-TO-USE.

---

# From "pro" to "studio grade": what editing needs next

What the big AI-education channels do, as checkable numbers. Each line is a future ticket.

| Area | Now | Studio grade target |
|------|-----|---------------------|
| Cuts | pauses removed | also cut "um", repeats and restarts (needs a transcript); J and L cuts so sound leads the picture by ~0.2 s |
| Joins | 10 ms fade (tiny dip) | equal-power crossfade under room tone; no clicks at any join |
| Loudness | as recorded | −14 LUFS for YouTube, peaks under −1 dBTP; music ducked 12–18 dB under speech |
| Voice | as recorded | noise removal, de-ess, gentle compression, high-pass at ~80 Hz |
| Captions | none | word-by-word, brand font, inside the Shorts safe zone, key words in accent colour |
| Motion | none | punch-in zoom 110–120% on emphasis, every 5–10 s, eased in and out |
| B-roll | none | cover jumps and long talking with screen shots or diagrams |
| Look | as shot | one consistent grade: exposure, white balance, light contrast, skin kept natural |
| Shorts | none | 9:16 crop that follows the face, hook in the first 2 s |
| Thumbnail | none | one click: face cut-out, 3–4 words, brand colours, readable at phone size |
| Taste | none | learn a channel's numbers (cut speed, zoom rate, caption style) into a preset you guide |

Order I plan to build next, same workflow each time: **captions** (the biggest jump in looking pro), **zooms**, **loudness and voice clean-up**, **learn-a-channel presets**, then **thumbnails**.
