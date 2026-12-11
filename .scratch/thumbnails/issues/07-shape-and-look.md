# 07: Thumbnail code shape and look

**Blocked by:** 06; the person-size item waits on the owner's corner answer
**Status:** ready-for-agent
Source: review-feature.md

- [ ] Ffmpeg.pngFrame; runPiped always has a helper; one inputPath (ffmpeg.ts)
- [ ] cutOut returns the cutout or undefined; the step builds the framed-photo fallback
- [ ] faceFinder / cutoutMaker required in the env the thumb step uses
- [ ] thumb-layout: one VARIANT table (wash, seeds, boxes); named layout numbers; checkTitleFits used by the step
- [ ] SvgImage type in its own module; one data-URI builder; no `as` casts or `?? '1.png'`; moments as a fixed tuple, probe once, cut each moment once
- [ ] png-pixels: one decoder; placeholder-cutout uses rasterise; switches kept apart from valued flags; ThumbResult names its input `source`
- [ ] Look: title box stops at the wash edge (≈ x 700 as template 1); variant 3 arrow always curves right and down from box 1 to box 2
- [ ] Look (after owner's answer): person as big as template 1
- [ ] verify journey thumb checks 2,000,000 bytes (not 2 MiB)
