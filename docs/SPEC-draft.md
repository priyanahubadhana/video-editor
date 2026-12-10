# Spec: Few-click creator video editor ("Clip Pilot", working name)

Status: draft 1, 10 Dec 2026. Built with the merged skill set (Matt Pocock flow: grill → to-spec → to-tickets → implement with TDD → mp-code-review; pstack ordering rule; owner's rule book). Open questions at the bottom are the grilling still to do.

## Problem Statement

Editing a talking-head video in the style of Ali Abdaal, Varun Mayya, Dan Martell or Matt Pocock takes hours: cutting pauses and retakes, cleaning audio, adding word-by-word captions, punch-in zooms, b-roll and text pop-ups, then making a thumbnail in Photoshop. The owner wants the same result in a few clicks.

## Solution

Drop raw footage into an "Inbox" folder and say "edit it" (or click one button). The editor:

1. Cleans the audio (Adobe Enhance Speech).
2. Transcribes with word timings (Whisper, runs free on the PC).
3. Cuts silences, ums and repeated takes (keeps the last good take).
4. Adds the creator style chosen as a preset: captions, punch-in zooms on key words, b-roll/text cards, light music bed.
5. Exports 16:9 long form, plus 9:16 shorts of the best moments (Adobe resize / quick cut).
6. Makes a thumbnail: best face frame → remove background → auto tone → big 3–4 word title on brand colours (Adobe image tools).
7. Puts everything in an "Outbox" folder and a review page, with a one-line "redo with changes" option.

## Style presets (first guess; owner to confirm)

| Preset | Look |
|---|---|
| Ali (calm, clean) | Soft cuts, warm grade, white rounded captions, gentle 110% zooms, minimalist text cards |
| Varun (fast, punchy) | Jump cuts every 2–4 s, bold yellow keyword captions, fast 120–130% punch-ins, meme/b-roll inserts, whoosh SFX |
| Dan (business coach) | High contrast, centred bold captions, key-point lower thirds, numbered frameworks on screen |
| Matt (teacher/screen) | Talking head + screen recording split, code/diagram zoom, clean minimal captions |

## User Stories

1. As a creator, I want to drop raw clips in one folder and get a finished video, so that I don't open a timeline.
2. As a creator, I want silences, ums and failed takes removed automatically, so that the video feels fast.
3. As a creator, I want word-by-word captions with key words highlighted, so that viewers watch with sound off.
4. As a creator, I want punch-in zooms on emphasis, so that a single-camera video doesn't feel static.
5. As a creator, I want my audio to sound studio-clean, so that a cheap mic is acceptable.
6. As a creator, I want to pick a style preset (Ali / Varun / Dan / Matt), so that the look matches the video type.
7. As a creator, I want b-roll or text cards where I mention a concept, so that the video has visual variety.
8. As a creator, I want 9:16 shorts cut from the best moments, so that one recording feeds every platform.
9. As a creator, I want a thumbnail made in one click from my footage, so that I skip Photoshop.
10. As a creator, I want 2–3 thumbnail variants, so that I can A/B test.
11. As a creator, I want to see a preview and ask for changes in plain words ("less zoom", "cut the intro"), so that fixes don't need a timeline.
12. As a creator, I want my brand (fonts, colours, logo) saved once, so that every video matches.
13. As a creator, I want the final files in Google Drive, so that I can post from my phone.

## Implementation Decisions

- Pipeline of deep modules behind one command (`edit <folder> --style ali`): Ingest → AudioClean → Transcribe → CutPlan → StylePlan → Render → Thumbnail → Publish.
- CutPlan and StylePlan are pure data (a JSON edit decision list) built from the transcript, so they can be tested without rendering video. This is the main test seam.
- Render uses ffmpeg locally (cuts, zoompan, ASS captions, overlays) so it's free and repeatable. Adobe quick cut / resize / render used where it beats ffmpeg (shorts reframing).
- Audio clean and thumbnail edits use the Adobe tools already connected.
- Transcription: faster-whisper with word timestamps, run on the PC.
- Delivery as a Claude skill ("/edit-video") plus a small script package; a button app can wrap the same command later.
- Presets live as small JSON files, so a new creator style is one file.

## Testing Decisions

- Test behaviour at the CutPlan/StylePlan seam: given a transcript, assert the cut list and zoom/caption events (no pixel tests).
- One end-to-end smoke test renders a 20-second sample clip and checks duration, captions present and file plays.
- TDD per ticket, review with mp-code-review before merge.

## Out of Scope (v1)

- Multi-camera sync, colour-grading LUT design, AI voice cloning, auto-posting to YouTube/Instagram.
- Copying any creator's exact assets, fonts or intros; presets imitate the general editing style only.

## Open questions (grilling, one at a time)

1. Form: Claude skill on PC (my pick), button app, or set up an existing tool? (on the card now)
2. Do you record on phone, webcam or camera, and is it mostly talking-head or screen recording?
3. Long-form YouTube, shorts, or both by default?
4. Where should the code live: a new private repo "video-editor" (my pick) or inside learning-notes?
5. OK to install free tools on your PC (Python, ffmpeg, Whisper)?
6. Your brand: name, colours, font, logo file?

## Owner additions (10 Dec 2026)

- **One-click AI editing driven by Claude.** The end goal is a Claude skill (`/edit-video`) and later a button: drop clips, say the style, Claude runs the whole pipeline, checks its own output (frames, loudness, sync) and hands back the video and thumbnails.
- **Every pro feature, high quality.** The pro list we build toward, in order:
  1. Cuts: silence (feature 1), filler words and retakes (Whisper), J and L cuts (sound leads or trails the picture).
  2. Transitions and fades: audio micro-fades at every join (feature 1, ticket 04), video dip-to-black / crossfade / whip-pan / zoom transitions, fade in and out at start and end.
  3. Audio: Adobe Enhance Speech, loudness to -14 LUFS for YouTube, music bed with auto-ducking under speech, SFX on cuts (whoosh, pop).
  4. Look: auto colour balance and a light creator grade per style, optional LUT, sharpening, 4K/1080p/vertical exports.
  5. Motion: punch-in zooms on emphasis, smooth Ken Burns on stills, animated word captions, lower thirds, text pop-ups, progress bar.
  6. B-roll and screen: stock or own b-roll on key words, screen-recording layouts (Matt style).
  7. Thumbnail: best face frame, background removal, auto tone, bold 3–4 word title, 2–3 variants.
- Quality bar for every feature: frame-accurate, no clicks, audio and video in sync, export settings YouTube recommends.
