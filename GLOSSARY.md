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
- **Reference video**: a finished video (a channel's, or the owner's own) that learn measures to learn a style from. Only read, never changed.
- **Shot change**: a frame where the picture changes a lot from the one before (ffmpeg scdet). In a reference video each one that is a new shot, or a punch-in in a pause, is a join.
- **Punch-in**: a sudden zoom in at a join (the zoom step's strength); "no zoom" when a video's joins are all hard cuts.
- **Caption look**: the caption colours (box, text) and, per layout (landscape, Shorts), its height, text size and words at a time.
- **No captions**: a style that burns none (`"noCaptions": true` in a preset); learn writes it when most reference videos were seen without captions.
- **Titles**: boxed text that stays on screen more than 3 s (a chapter title); not read as captions.
- **Picture look**: a video's brightness, contrast, saturation and warmth (signalstats), in the learn report only.
- **Measure**: one entry of the measuring table (src/measure/measures.ts): how to read it from a video, where it goes in a preset, the style's own value, how to show it, how far off is close and what to say when it is not. learn and compare share it.
- **Video reading**: one video's value for each measure (left out when the video did not show it).
- **Learned style**: what learn writes: a preset (`<name>.style.json`, read by `edit --style`) that extends the built-in closest in pace, and a report (`<name>.style.md`).
- **Reference numbers**: what learn measured that the editor has no setting for (pace, time between cuts, loudness, words at a time), kept in the learned preset so compare can score an edit on them.
- **Spread**: the lowest and highest value of a number across the reference videos; **unsure** when they differ by more than 25% of the median.
- **Compare score**: 0 to 100, the mean closeness of the rows compare could score (close = 1, falling to 0 at four tolerances off; "not seen" rows are left out, "absent" rows count).
- **Thumbnail**: a 1280x720 picture for the video's page (a frame with the face cut out, the title in a painted box, on a coloured wash). `thumb` makes three variants, `out/<name>.thumb-1..3.png`.
- **Title words**: the 3 to 4 big words on a thumbnail: the owner's `--title` as given (at most 4 words, lines of at most 14 characters), or else the 3 most-said content words of the transcript in spoken order (fillers and stop words out). The two-box variant splits them into two parts.

_Avoid_: "segment" (use speech part, or zoom stretch for the zoom plan), "EDL" in code (use cut list), "cut" for the place two shots meet in code (use join; "cut" is the step, and the report's plain words).
