# 06: Thumbnail review bugs and spec gaps

**Blocked by:** none
**Status:** done
Source: review-feature.md

- [x] PNGs saved as RGB (no alpha); limit 2,000,000 bytes; over it, re-encode smaller (quantise, else high-quality JPEG named .jpg; JPEG never needed, see DECISIONS) instead of failing; tests on a noisy clip and on the over-limit branch
- [x] `edit --thumbnails` checks face finder and cutout maker before editing; a thumbnail failure after the edit still prints the finished video path
- [x] `edit --thumbnails --title "…"` passes the title
- [x] fetch-face-model: versioned model URLs (not /latest/), timeout and size cap
- [x] missing/zero duration from probe → a plain sentence
- [x] When fewer than 3 distinct moments exist, the output line says which variants share a frame
- [x] Ctrl+C during the cutout stops cleanly (e2e)
- [x] pre-push on Windows Git Bash: point VE_*_MODEL at $ROOT/models instead of linking models/ (no 150 MB copy); attack-hooks still pass
