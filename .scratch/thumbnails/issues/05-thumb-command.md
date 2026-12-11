# 05: The thumb command, edit --thumbnails, check picture, verify journey

**Blocked by:** 01, 02, 03, 04
**Status:** ready-for-agent

- [ ] `node src/cli.ts thumb <video> [--title] [--out]` writes out/<name>.thumb-1..3.png and out/<name>.thumbs-check.png (all three on a white page and at phone size); never overwrites; raw footage untouched; Ctrl+C stops cleanly
- [ ] `edit --thumbnails` runs it on the edited video
- [ ] Verify journey `thumb` (real run, size, corner clear, under 2 MB) with a --sabotage
- [ ] Proof picture copied to /mnt/project-files/video-editor/proof/thumbnails.png
- [ ] Corner rule reworded (from the cutout proof, 11 Dec): the bottom-right 140x60 keeps no title, face or other text, but the person's body may run under it (YouTube's time stamp covers it); no square notch cut out of the shoulder
- [ ] A frame where the segmenter finds no person falls back to the framed picture (not exit 2)
- [ ] scripts/__pycache__/ git-ignored
