# Learn (closed loop)

`VE_PYTHON=... node $V journey learn` (needs Whisper: `edit` captions the reference). Makes a reference the way a channel would: `edit` on the talk clip with a made-up preset (`verify-custom`: padding 0.16 s, zoom 1.09, normal's captions; numbers no built-in has), copies the finished file into a fresh reference folder, then `learn <folder> --name learned --out <out>`.

Checks: exit 0 and both files; the preset is one `parseStyle` (`edit --style`) reads; padding and punch-in (how much closer) learned back within 10%; caption height within 3% of the frame, size within 10%, pill and ink within ΔE 10 of the brand cream and ink; reference numbers (pace, cut rate, loudness, words per line) kept for compare; the report records the picture look and says the zoom in plain words; the reference video's checksum unchanged and nothing written into its folder; raw checksum. The shortest cut pause (minSilence) is not checked: a finished video no longer shows the pauses that were cut, so learn estimates it (the report says so).

`--sabotage truth` checks against a truth 1.5 times too big: padding and punch-in must FAIL.

Evidence: `learn/` (`edit/`, `learn/` command folders, `learned.style.json`, `learned.style.md`, `numbers.json`), `raw-checksum-learn.txt`.
