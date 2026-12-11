# 01: Pick the best face frames

**Blocked by:** none
**Status:** done

- [x] Sample the video every 0.5 s (ffmpeg), detect faces with MediaPipe blaze_face_short_range through a Python helper (same venv as Whisper; model fetched once into models/, git-ignored)
- [x] Pure scoring: one clear face; face size × sharpness × centred/eyes-level; frames with 0 or 2+ faces dropped
- [x] Pick the top 3 at least 3 s apart; fewer when the video is short; none with no face (plain reason)
- [x] Missing Python/mediapipe/model → a plain sentence saying how to install, exit 2
