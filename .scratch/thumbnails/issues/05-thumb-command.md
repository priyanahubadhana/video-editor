# 05: The thumb command, edit --thumbnails, check picture, verify journey

**Blocked by:** 01, 02, 03, 04
**Status:** ready-for-agent

- [ ] `node src/cli.ts thumb <video> [--title] [--out]` writes out/<name>.thumb-1..3.png and out/<name>.thumbs-check.png (all three on a white page and at phone size); never overwrites; raw footage untouched; Ctrl+C stops cleanly
- [ ] `edit --thumbnails` runs it on the edited video
- [ ] Verify journey `thumb` (real run, size, corner clear, under 2 MB) with a --sabotage
- [ ] Proof picture copied to /mnt/project-files/video-editor/proof/thumbnails.png
- [ ] No square notch cut out of the shoulder (from the cutout proof, 11 Dec): place and size the cutout so the person ends left of the bottom-right 140x60 corner, which stays plain wash (ticket 03's corner test stays unchanged)
- [ ] A frame where the segmenter finds no person falls back to the framed picture (not exit 2)
- [ ] scripts/__pycache__/ git-ignored
