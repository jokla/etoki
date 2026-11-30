# 07: Chapter clips, posters and timeline.json

**What to build:** `etoki render` also writes one clip per Chapter (rendered as its own segment, not cut from the full video, so it starts cleanly and ends on its settled frame), a poster PNG of each Chapter's first frame, and a timeline JSON with every Beat, word and Cue time. Files are numbered in Chapter order and named by Chapter id.

**Blocked by:** 02

**Status:** resolved

- [x] Seam B: the number of clips equals the number of Chapters, each with the expected duration
- [x] Seam A (frame function, not pixel hash): each clip's last frame time yields the same SVG as the settled frame of the Chapter's last Beat
- [x] Seam B: one poster per Chapter exists
- [x] The timeline JSON matches the compiled timeline and is byte-identical across renders

## Comments

- 2026-11-30: Built and merged on month-one-captioned-explainer (all acceptance criteria met; tests pass).
