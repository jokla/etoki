# 04: Theme and output settings

**What to build:** Project settings control theme colours and font, resolution and frame rate, and `etoki render` has a switch for captioned or silent output. The default theme is the clean technical look (Inter embedded, restrained palette). Captioned and silent versions differ only in the caption text: the band is reserved either way.

**Blocked by:** 02

**Status:** resolved

- [x] Seam A: changing a theme colour in project settings changes the colour of drawn elements
- [x] Seam A: with captions off, the frame has no caption text but Components lay out identically
- [x] Seam B: a render at a non-default resolution and fps produces a video with those properties
- [x] Unknown settings and invalid values are reported with locations

## Comments

- 2026-11-30: Built and merged on month-one-captioned-explainer (all acceptance criteria met; tests pass).
