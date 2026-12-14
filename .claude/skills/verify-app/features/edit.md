# Edit end to end

`node src/cli.ts edit <raw clip>` runs cut, zoom, caption and names one finished file.

## Driving it with verify.mjs
`VE_PYTHON=... node $V journey edit`. Checks: exit 0; the finished file exists; shorter than the raw clip; A/V within 0.04 s; the cream caption pill shows on the finished file's frames (still saved); raw checksum. Evidence: `edit/`.

The journey's file-name assumptions live in ONE constant, `EDIT_FILES` in `scripts/verify.mjs` (finished file `talk.edited.mp4`, cut-stage file `talk.cut.mp4`); change only that if the edit step's files change (ticket R3).

Sabotage name: `no-captions` (looks for the pill in the cut-stage file, which has none).

Proof run 10 Dec: 18.55 -> 12.96 s, A/V equal, pill on 284 of 324 frames.
