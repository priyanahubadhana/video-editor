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
- **Word**: one spoken word with its start and end in seconds of the cut video, as the transcriber heard it (a filler like "um" is marked, not removed).
- **Caption line**: the few words shown on screen together, with the seconds they are shown.
- **Fix**: one correction from the owner's fixes file (`wrong => right`), applied to the words before captions are made.
- **Zoom plan**: the zoom step's saved answer (`<name>.zoom.json`): the strength, the focus and the ordered zoom stretches; the renderer decides nothing.
- **Zoom stretch**: a stretch of the output that goes from one zoom to another (equal means held). Not a "segment".
- **Focus**: where the zoom centres, as a share of the picture (x across, y down); it stays on the same screen pixel at a punch-in.
- **Strength**: how much closer a punch-in is (1.12 = 12% closer); 1 means no zoom at all.
- **Push**: the slow, eased 3% zoom-in across one speech part longer than 6 s. Decided per speech part; never across a join.
- **Measure cache**: what learn measured in each reference video, kept between runs (keyed by the video's path, size and time and the ffmpeg version), so a stopped learn picks up where it was.
- **Absent**: something a video was looked at for and seen not to have (no captions, no zoom); unlike "not seen", compare scores it.
_Avoid_: "segment" (use speech part, or zoom stretch for the zoom plan), "EDL" in code (use cut list).
