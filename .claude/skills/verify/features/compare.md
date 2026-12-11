# Compare

`VE_PYTHON=... node $V journey compare` (needs Whisper). Edits the talk clip in the made-up `verify-custom` preset (as `journey learn` does), then `compare <edit> --style <that preset> --out <reports>` and `compare <edit> --style punchy`.

Checks: exit 0; at least 90 out of 100 against its own style; at least 15 lower against punchy, which says "pauses much longer" and "zoom a bit small"; `--out` wrote `talk.compare.md`; the compared video's checksum unchanged and nothing written beside it without `--out`; raw checksum.

`--sabotage style` compares against punchy where the edit's own style is expected: both score checks must FAIL.

Evidence: `compare/` (command folders, `talk.compare.md`, `numbers.json`), `raw-checksum-compare.txt`.
