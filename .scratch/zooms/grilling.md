# Grilling: punch-in zooms (10 Dec 2026)

Owner away with full permission: Claude's picks, logged in docs/DECISIONS.md. Learned from Matt Pocock's course-video-manager ("Clip Zoom") and the studio-grade table in docs/WORKFLOW-REPORT.md.

## Facts checked
- The cut step saves `<name>.cut.json` with the kept parts (source times); output join times are the running sum of part lengths.
- The test clip is 1080p; a 112% punch-in crops to 1714x964 and scales back up (lanczos): slightly softer, acceptable; 4K sources lose nothing.
- OpenCV 5.1 installs from PyPI, but its face detector needs a separate model file; face-centred framing is a later ticket.
- Taste (brand-kit/TASTE.md): calm, precise, "satisfying"; nothing jumps or jitters.

## Q1. When does it zoom? → **at the joins the cut made, alternating normal and punched-in, so each jump cut looks like a camera change** (my pick)
This is the main trick creators use to hide jump cuts. Worry: a video with few joins gets few zooms; slow push-ins (Q3) fill that.

## Q2. Hard switch or eased at a join? → **hard switch exactly on the join frame** (my pick)
It's already a cut, so a hard punch reads as a second camera. Easing across a cut looks like a mistake. Worry: none.

## Q3. Motion inside long parts? → **a slow push-in (+3%) over any part longer than 6 s, eased in and out** (my pick)
Keeps long talking alive without jitter. Worry: some may find any motion busy; calm style can turn it off.

## Q4. How strong? → **tied to the cut style: calm 1.06, normal 1.12, punchy 1.18** (my pick)

## Q5. Where is the centre? → **a framing point, default x 50%, y 40% (a talking head's eyes), a setting; face tracking later** (my pick)
Worry: an off-centre speaker gets cropped badly until face tracking lands; the setting is the escape.

## Q6. Very short parts? → **a part under 1.0 s keeps the previous zoom** (my pick)
Avoids flicker. Worry: none.

## Q7. Order with captions? → **cut → zoom → caption, so captions never zoom** (my pick)

## Q8. One click? → **a new `edit <clip> --style` command runs cut → zoom → caption in one go, writing every step's files** (my pick)
This is the owner's "one-click" ask. Worry: one long command; it prints each step and stops cleanly on Ctrl+C.

## Q9. Proof? → **frame-exact: the zoom changes on the join frame (±0 frames); no zoom change anywhere else except the slow push; A/V sync unchanged; render quality: SSIM vs a reference crop ≥ 0.98** (my pick)
