# 04: Smooth joins

**What to build:** every join gets a 10 ms audio fade out and fade in so cuts don't click; the first and last edges of the output are not faded. Audio and video stay in sync over many joins.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] At a join, the audio samples within 2 ms of the join are near zero (measured on a synthetic tone clip: the sharp step is gone)
- [ ] With 10 joins, the output's audio and video lengths differ by less than one frame
- [ ] The first 10 ms and last 10 ms of the output are not faded
