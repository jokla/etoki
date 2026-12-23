# 08: Tracer: play a Movement from the file

**What to build:** `{device play open}` on an Assembly whose GLB has an animation called `open`: its Parts move, turn and change size in the video, in the original look, with `back` and a duration.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] Preparing keeps the file's animations as plain data per Part (place, turn, size over time) in the prepared Model, corrected for the scaling and merging that preparing does
- [ ] Seam A: a Part's pose at the start, in the middle, at the end, backwards, and with a duration of its own; a Movement's length counts for its Beat (`cueLength`)
- [ ] Seam A: each error in "Rules for a Movement", in words the Director can act on; an unknown name lists those the file has and the closest one
- [ ] Seam B: a Part turned by a quarter and halved in size is drawn so, and the video is the same bytes twice
- [ ] A Model without Movements prepares and renders the same bytes as before
- [ ] ADR for Movements, and the term in the glossary
- [ ] It is not made for the logo: the test uses a hinge or a wheel, built with `test/support/glb.ts`

`PartState.position` in `src/state.ts` becomes a full pose. `spike/logo/deprecated/carved/open.patch` (on the author's disk only) shows which lines of `draw/scene.ts` and `draw/styled.ts` that touches; its `spin.ts` is a trial for one logo and not to be used.

## Comments
