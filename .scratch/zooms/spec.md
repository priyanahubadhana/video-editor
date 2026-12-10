# Spec: punch-in zooms and one-click edit

## Problem
After the silence cutter, every join is a visible jump cut. Creator edits hide them with punch-in zooms and keep long talking alive with slow pushes. Running cut, zoom and caption by hand is three commands.

## Solution
- `zoom <cut video> [--cut-list file] [--strength calm|normal|punchy|<number>] [--focus x,y] [--out folder]`: reads the cut list next to the video (`<base>.json` / `.cut.json`), plans zooms as data, renders them in one ffmpeg pass.
- `edit <raw clip> [--style calm|normal|punchy] [--out folder]`: cut → zoom → caption, one click.

## User stories
1. Each jump cut becomes a punch-in or punch-out, exactly on the join frame.
2. Long parts (> 6 s) slowly push in by 3%, eased, so nothing jumps.
3. Strength follows the style (1.06 / 1.12 / 1.18) unless I give a number (1.0–1.3).
4. I can set where the zoom centres (default 50%, 40%).
5. Parts under 1 s keep the previous zoom (no flicker).
6. Sound is untouched and in sync.
7. `edit` gives me the finished captioned video from a raw clip in one command, with each step's files kept.
8. Same safety as other steps: never overwrite, never write into inbox, Ctrl+C cleans up, plain errors.

## Implementation decisions
- Domain `src/domain/zoom-plan.ts`: from cut list + settings → a list of zoom segments `{start, end, from, to, ease}` in output seconds. Pure.
- Render `src/render/zoom-filter.ts`: plan → one ffmpeg filter expression (crop with time-based w/h/x/y expressions + scale back with lanczos), frame-exact at joins (boundaries in frame numbers, like the renderer).
- Step `src/steps/zoom/` registered in the step table; outputs `.zoom.mp4` and `.zoom.json` (the plan). Audio stream copied.
- Step `src/steps/edit/` composes cut, zoom and caption through the step table; outputs each step's files; prints each step.

## Testing decisions
- Unit: plan (alternation, short parts, push-in, strength, focus clamps so the crop never leaves the frame); filter text.
- e2e with fake ffmpeg for wiring; real ffmpeg e2e on a tiny synthetic clip with a frame-number overlay to prove the zoom changes exactly at join frames.
- Real proof: verify journey on the talk clip; stills either side of each join.

## Out of scope
Face tracking, emphasis-word zooms, b-roll, transitions other than the hard punch.
