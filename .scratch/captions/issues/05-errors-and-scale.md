# 05: Plain errors and real size

**Blocked by:** 01
**Status:** ready-for-agent

- [ ] Python missing, pywhispercpp missing, model missing: exit 2 with one sentence naming what to install (test each with a fake)
- [ ] Video with no audio: exit 1, plain sentence
- [ ] Ctrl+C cleans temp files (same as cut)
- [ ] 10-minute 1080p: time and peak memory measured and written in the ticket comments
- [ ] e2e helper kills the CLI child when a test times out or fails (10 Dec: a child from a timed-out test of mid-development code spun at 100% CPU for 38 min, rewriting and deleting its .json)
