# 03: Right words: vocabulary, corrections, no fillers

**Blocked by:** 01
**Status:** ready-for-agent

- [ ] Channel vocabulary (Prompt to Product, AI, Claude) always passed to Whisper; `--words words.txt` adds more
- [ ] `--fix fixes.txt` (lines `wrong => right`, case-insensitive, whole words) applied after transcription
- [ ] um, uh, umm, erm, hmm left out of captions and srt (kept in words.json, marked filler)
