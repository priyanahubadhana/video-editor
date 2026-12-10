# 04: Odd-size input renders instead of failing

**Blocked by:** none
**Status:** ready-for-agent

Found in zooms 02 review: a video with an odd width or height fails inside x264 with a raw error and exit 2 (cut and zoom). 

- [ ] Odd sizes render (pad or scale to even, said once in the summary), or exit 1 with a plain sentence; test both cut and zoom
