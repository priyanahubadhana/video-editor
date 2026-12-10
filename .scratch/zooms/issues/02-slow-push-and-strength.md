# 02: Slow push-in on long parts, strength from style

**Blocked by:** 01
**Status:** ready-for-agent

- [ ] Parts over 6 s push in +3% eased (smoothstep) across the part; no step changes between frames larger than 0.1% (no jitter)
- [ ] `--strength calm|normal|punchy|<1.0–1.3>`; default from the cut list's style; bad value → exit 1
- [ ] Quality: SSIM ≥ 0.98 against a reference crop at a few frames; lanczos scaling
