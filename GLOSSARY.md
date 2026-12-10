# Glossary

- **Raw clip**: the owner's original recording. Lives in `inbox/`, read-only.
- **Silence**: a stretch where the audio stays below the noise floor for at least the style's minimum length. Has a start and end in seconds.
- **Noise floor**: the loudness (dB) under which audio counts as silent. Default -35 dB.
- **Speech part**: a stretch of the raw clip to keep. Start and end in seconds of the raw clip.
- **Padding**: extra time kept before and after each speech part so words are not clipped.
- **Cut list**: the ordered speech parts to keep, plus the settings that made them. Saved as `<name>.cut.json`. Later steps (captions, zooms) read it.
- **Cut style**: a named set of cut settings: `calm`, `normal`, `punchy`.
- **Join**: the place in the output where two speech parts meet.
- **Render**: making the output video from a raw clip and a cut list.
_Avoid_: "segment" (use speech part), "EDL" in code (use cut list).
