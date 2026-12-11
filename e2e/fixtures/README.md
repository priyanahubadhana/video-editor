# Test fixtures

## portrait.jpg

A real human face for the face-finding tests (thumbnails ticket 01). 512x600 JPEG, 61 KB.

- **Who / what:** Commodore Grace M. Hopper, USN, official U.S. Navy portrait (1984).
- **Original source:** U.S. Navy / Naval History and Heritage Command, photo NH 96919-KN; on Wikimedia Commons as
  https://commons.wikimedia.org/wiki/File:Commodore_Grace_M._Hopper,_USN_(covered).jpg
- **Licence:** public domain in the United States: a work of a U.S. federal government employee made as part of official duties (17 U.S.C. § 105).
- **This copy:** taken byte for byte from matplotlib 3.11.2's bundled sample data (`matplotlib/mpl-data/sample_data/grace_hopper.jpg`,
  sha256 a8ca6d734765703b09728ab47fe59f473d93ae3967fc24c7c0288c3c7adb7130, the same as matplotlib's RECORD lists), which ships it as the public-domain Grace Hopper portrait.
- Fetched 11 Dec 2026. The Commons page could not be opened from the build sandbox (network rule), so the licence is recorded from the
  photo's known provenance; check the Commons page above before using it anywhere other than tests.

Tests build their videos from this still with ffmpeg in temp folders (sharp, blurred, moved, a stretch with no face); nothing is written here.
