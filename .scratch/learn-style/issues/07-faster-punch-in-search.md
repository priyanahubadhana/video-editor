# 07: Faster punch-in search (4 step tests time out)

**Blocked by:** 06 (built on its branch, because 06 moved the measuring code)
**Status:** done

After a machine restart, 4 step tests hit the 5 s limit on both workflow-setup and the 06 branch (2 in compare-step, 2 in learn-step). Root cause: `punchIn` (src/domain/punch-in.ts) does a brute-force grid, about 4,100 coarse guesses over a half-size frame plus 525 fine guesses over the full frame, both ways round: about 45 million pixel samples, ~0.8 s a join.

- [x] The 4 timing-out tests pass under the existing 5 s limit with no change to any test or to the limit
- [x] A coarse-to-fine search (for example quarter size, then half, then full, each around the last best), or another cheaper search, keeps every existing punch-in precision test green unchanged
- [x] The learn closed loop still learns 1.03 and 1.09 back (verify journey `learn` passes, and its --sabotage still fails)
- [x] Time per join measured before and after and written in the commit message

## Done (11 Dec 2026)
- Cause confirmed by profiling: 6 punchIn calls took 5.26 s of the 5.29 s compare test (about 880 ms each).
- 6b7d43d sample positions once per row and column (same numbers): 320-350 ms a join. 8adb531 coarse to fine with walking windows: 80-190 ms a join.
- The 4 step tests pass under 5 s, unchanged; punch-in tests 7/7 unchanged; journey learn PASSED (0.09 vs 0.09), --sabotage truth FAILED (2) as it should.
