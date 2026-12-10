# Zooms

`node src/cli.ts zoom <cut video>` zooms in on alternate parts (the hard punch at each join) and pushes 3% over a part longer than 6 s; writes `.zoom.mp4` + `.zoom.json` next to the cut.

## Driving it with verify.mjs
`node $V journey zooms` (needs `make-talk` only for the work folder). It makes a 640x360 marker clip (the repo's `src/testing/marker-clip.ts`: red and blue square, their distance is the zoom) with tone 3 / silence 2 / tone 3 / silence 2 / tone 8 s, runs `cut` then `zoom`, and tracks both squares on every frame. Checks: 3 parts; frame counts equal; zoom switch frames == cut join frames (running sum of part lengths x fps, rounded); part 1 and 3 unzoomed, part 2 at the strength; push step <= 0.1% per frame, ends about +3%, no repeated frame (framemd5); A/V equal; raw checksum. Evidence: `zooms/` (`numbers.json`, `zoom-ratio-per-frame.json`, `still-joinN-before|after.png`, cut list, zoom plan).

Sabotage names: `join-frames` (expects joins +2 frames), `push` (limit 1e-6).

Proof run 10 Dec: joins and switches both at frames 78 and 159; push max step 0.054% over 203 frames, ratio x1.0296.
