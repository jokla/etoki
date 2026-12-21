# 10: Views, orbit and a clear line of sight

**What to build:** Named `views` in the Model, a view on any Part, and `orbit`. Looking at a Part fades what stands between it and the camera. Moves are smooth and start from wherever the camera is.

**Blocked by:** 08

**Status:** ready-for-agent

- [ ] Seam A: the camera at any time follows the Cues, with no jumps
- [ ] Seam A: a viewed Part fills a sensible share of the area, also in a small `area`
- [ ] Seam B: a Part behind another one is visible once viewed, and the front one returns afterwards
- [ ] An unknown view is an error with the closest name
