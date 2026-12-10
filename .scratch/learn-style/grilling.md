# Grilling: learn a channel's editing style (11 Dec 2026)

Owner's ask (10 Dec): "Make the editor which can learn and predict any theme in depth so I just need to guide it to channel and it'll learn everything there." Owner away with full permission: Claude's picks, logged in docs/DECISIONS.md. Lesson from the brand thread: taste only became right once it was written down as numbers and every output was checked against them.

## Facts checked
- The editor now has one `Style` (cut, zoom, caption, terms; voice coming) and loads presets from JSON with `extends` (R2). A learned style can simply BE a preset file.
- ffmpeg here can measure: shot changes (scdet), pauses (silencedetect), loudness (ebur128), picture stats (signalstats: brightness, saturation), black/frozen frames. Whisper gives words per minute and word timing.
- Downloading YouTube videos breaks YouTube's terms; this session also can't reach YouTube. The YouTube Data API (titles, durations, thumbnails, view counts) needs an API key = a login → ask the owner first.

## Q1. Where do the reference videos come from? → **files the owner puts in `styles/<name>/` (videos they have the right to use: their own, or ones they downloaded with permission); the tool never downloads from YouTube** (my pick)
Worry: not quite "just point at a channel". The channel-URL path (metadata + thumbnails only, through the official API) is a later ticket that needs the owner's API key.

## Q2. What does it learn? → **numbers that map to the editor's own settings** (my pick)
- Pace: pause lengths kept (→ cut minSilence, padding), words per minute.
- Cuts: shots per minute and average shot length (→ zoom: how often a punch happens, strength).
- Loudness: integrated LUFS, peak (→ voice target).
- Captions: on/off, position (height %), size, box colour, text colour, words per line (→ caption layout).
- Look: brightness, contrast, saturation, warmth (recorded now; used when a "look/grade" step exists).
Worry: captions are the hardest to read from pixels; done in its own ticket.

## Q3. Output? → **a preset JSON (`styles/<name>/style.json`, `extends` the nearest built-in) plus a plain report card (`report.md`) showing each number, its spread across the videos, and what it changed** (my pick)

## Q4. How do we know it learned right? → **closed loop: make reference clips with our own editor at known settings (calm / punchy / a custom preset), learn from them, and the learned preset must land within ±10% of the true settings; then `compare` an edit against the style and show the distance** (my pick)
Worry: synthetic references are cleaner than real channels; the owner's own videos are the first real test.

## Q5. Several videos disagree? → **use the median, show the spread; flag a number as "unsure" when videos disagree by more than 25%** (my pick)

## Q6. Taste over time? → **later ticket: the owner marks outputs 👍/👎 and notes; the preset moves toward liked ones (stored in styles/<name>/taste.json)** (my pick)
