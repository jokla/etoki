# 07: Chapter clips, posters and timeline.json

**What to build:** `etoki render` also writes one clip per Chapter (rendered as its own segment, not cut from the full video, so it starts cleanly and ends on its settled frame), a poster PNG of each Chapter's first frame, and a timeline JSON with every Beat, word and Cue time. Files are numbered in Chapter order and named by Chapter id.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Seam B: the number of clips equals the number of Chapters, each with the expected duration
- [ ] Seam B: each clip's last frame equals the settled frame of the Chapter's last Beat (compare with a Seam A rasterisation or pixel hash)
- [ ] Seam B: one poster per Chapter exists
- [ ] The timeline JSON matches the compiled timeline and is byte-identical across renders
