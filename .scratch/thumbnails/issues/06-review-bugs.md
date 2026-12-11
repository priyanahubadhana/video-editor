# 06: Thumbnail review bugs and spec gaps

**Blocked by:** none
**Status:** ready-for-agent
Source: review-feature.md

- [ ] PNGs saved as RGB (no alpha); limit 2,000,000 bytes; over it, re-encode smaller (quantise, else high-quality JPEG named .jpg) instead of failing; tests on a noisy clip and on the over-limit branch
- [ ] `edit --thumbnails` checks face finder and cutout maker before editing; a thumbnail failure after the edit still prints the finished video path
- [ ] `edit --thumbnails --title "…"` passes the title
- [ ] fetch-face-model: versioned model URLs (not /latest/), timeout and size cap
- [ ] missing/zero duration from probe → a plain sentence
- [ ] When fewer than 3 distinct moments exist, the output line says which variants share a frame
- [ ] Ctrl+C during the cutout stops cleanly (e2e)
- [ ] pre-push on Windows Git Bash: point VE_*_MODEL at $ROOT/models instead of linking models/ (no 150 MB copy); attack-hooks still pass
