# 09: No-captions polish (from the 08 review)

**Blocked by:** none
**Status:** done

- [x] compare: when the style has no captions, the Style column of each caption row says "no captions" (not calm's unused look) (src/domain/compare-style.ts:38/63)
- [x] edit with a no-captions style: `--words` / `--fix` are refused with a plain sentence (they would do nothing); `edited.json` does not label the video "captioned" (src/steps/edit/edit-step.ts:93)
- [x] the learn report test for "no zoom" also checks the "Punch-in zoom at cuts: none" line is present (new test; the old one stays)
