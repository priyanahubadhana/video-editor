# Thumbnails

`node src/cli.ts thumb <video> [--title "..."] [--out folder]` writes `<name>.thumb.1.png`, `.2.png`, `.3.png` (1280x720), `<name>.thumb.check.png` (all three on a white page at 400 px and at phone size 168 px) and `<name>.thumb.json`. `edit --thumbnails` does the same on the finished video (`<name>.edited.thumb.*`).

## Driving it with verify.mjs
`VE_PYTHON=<python with pywhispercpp and mediapipe> node $V journey thumb` (after `make-talk`). It builds `inbox-thumb/talk-face.mp4` (read-only): the public-domain portrait (e2e/fixtures/portrait.jpg) 600 px high on grey at 1280x720, speaking the talk clip's flite sentences, then runs `thumb` with no `--title`, so real Whisper titles it and real MediaPipe finds the face and cuts the person out.

Checks: exit 0; the three thumbnails, check picture and data file exist; every title word is in the spoken script; each thumbnail 1280x720 (ffprobe), under 2 MB, and its bottom-right 140x60 plain wash (worst ΔE from the wash colour under 18, read with ffmpeg); the check picture wider than 1280; raw checksum unchanged and nothing written beside the clip. Evidence: `thumb/` (the PNGs, command, numbers.json with the run time).

The journey's file-name assumptions live in ONE constant, `THUMB_FILES` in `scripts/verify.mjs`.

Sabotage names: `corner` (measures x 900, where the person stands, instead of the corner), `size` (a 1 KB limit instead of 2 MB).

Proof run 11 Dec: 12.5-13.4 s, title "Hello welcome back", thumbnails 1.68 MB each, corner worst ΔE 13.0-13.8; `--sabotage corner` fails with ΔE 86-97, `--sabotage size` fails at 1675-1683 KB.
