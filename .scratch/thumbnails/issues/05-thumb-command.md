# 05: The thumb command, edit --thumbnails, check picture, verify journey

**Blocked by:** 01, 02, 03, 04
**Status:** done

- [x] `node src/cli.ts thumb <video> [--title] [--out]` writes out/<name>.thumb-1..3.png and out/<name>.thumbs-check.png (all three on a white page and at phone size); never overwrites; raw footage untouched; Ctrl+C stops cleanly
- [x] `edit --thumbnails` runs it on the edited video
- [x] Verify journey `thumb` (real run, size, corner clear, under 2 MB) with a --sabotage
- [x] Proof picture copied to /mnt/project-files/video-editor/proof/thumbnails.png
- [x] No square notch cut out of the shoulder (from the cutout proof, 11 Dec): place and size the cutout so the person ends left of the bottom-right 140x60 corner, which stays plain wash (ticket 03's corner test stays unchanged)
- [x] A frame where the segmenter finds no person falls back to the framed picture (not exit 2)
- [x] scripts/__pycache__/ git-ignored

Done 11 Dec 2026 (branch th05-thumb-command). Names are `<name>.thumb.1..3.png` and `<name>.thumb.check.png` (one claim; see docs/DECISIONS.md). Proof: verify journey thumb (normal pass, --sabotage corner and size fail), /mnt/project-files/video-editor/proof/thumbnails.png.
