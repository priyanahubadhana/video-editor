# Cut with styles

The user gives a talking clip and a style; the CLI removes pauses and writes a shorter video plus a cut list. `calm` keeps the most breathing room, `punchy` the least.

## Sub-features

- `styles-calm`, `styles-normal`, `styles-punchy`: each style writes `talk.cut.mp4` + `talk.cut.json` with that style recorded.
- `styles-order`: output length calm > normal > punchy.
- `styles-speech`: loud speech kept (>= 95% of 10 ms windows above -30 dBFS).
- `styles-noise`: `--noise <dB>` changes what counts as silence.
- `styles-summary`: one stdout line `X s -> Y s (N% removed), style S, noise floor D dB`.

## How to get to it (user POV)

- `node src/cli.ts cut <clip>` (default style normal, folder `out/`).
- `... --style calm|normal|punchy`, `... --noise -40`, `... --out <folder>`.

## Driving it with verify.mjs

Preconditions: doctor OK; `make-talk` done.

- **All three styles.** `node $V journey cut-styles`. Prints PASS/FAIL per check and `JOURNEY PASSED`; exit 0. Proof run: calm 18.52 -> 14.24 s, normal 12.76 s, punchy 12.04 s, 100% loud speech kept, drift 0.000 s.
- **Noise floor (hand-driven).** In the work folder: `node <repo>/src/cli.ts cut inbox/talk.mp4 --noise -20 --out out/noise`. Louder floor than room tone, so the summary should say `noise floor -20 dB`; compare `numbers` via `node $V measure inbox/talk.mp4 out/noise/talk.cut.mp4`.
- **Look at the stills.** Open `still-1..3.png` in the style folder; the picture is the testsrc2 pattern, not a black frame.

## Gotchas

- flite pads each sentence with ~0.2 s of silence, so all three styles found 6 parts on the stand-in clip; styles differ by padding and minimum silence, not part count. Do not assert distinct part counts.
- Default `--out` is `out/` relative to cwd; the journey uses `--out out/<style>` so names stay `talk.cut.*`.
- Needs ffmpeg built with libflite for `make-talk`; otherwise use `--from`.
