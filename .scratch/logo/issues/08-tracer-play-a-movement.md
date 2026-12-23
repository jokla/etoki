# 08: Tracer: play a Movement from the file

**What to build:** `{device play open}` on an Assembly whose GLB has an animation called `open`: its Parts move, turn and change size in the video, in the original look, with `back` and a duration.

**Blocked by:** none

**Status:** resolved

- [x] Preparing keeps the file's animations as plain data per Part (place, turn, size over time) in the prepared Model, corrected for the scaling and merging that preparing does
- [x] Seam A: a Part's pose at the start, in the middle, at the end, backwards, and with a duration of its own; a Movement's length counts for its Beat (`cueLength`)
- [x] Seam A: each error in "Rules for a Movement", in words the Director can act on; an unknown name lists those the file has and the closest one
- [x] Seam B: a Part turned by a quarter and halved in size is drawn so, and the video is the same bytes twice
- [x] A Model without Movements prepares and renders the same bytes as before
- [x] ADR for Movements, and the term in the glossary
- [x] It is not made for the logo: the test uses a hinge or a wheel, built with `test/support/glb.ts`

`PartState.position` in `src/state.ts` becomes a full pose. `spike/logo/deprecated/carved/open.patch` (on the author's disk only) shows which lines of `draw/scene.ts` and `draw/styled.ts` that touches; its `spin.ts` is a trial for one logo and not to be used.

## Answer

**Where things are** (`plugins/3d/src`): `prepare/movements.ts` turns the file's animations into data; `movement.ts` has the `play` Cue, its pose and its checks; `pose.ts` has the pose type and its sums. Tests: `test/assembly-movement.test.ts` (Seam A) and `test/assembly-movement-render.test.ts` (Seam B). [ADR 0011](../../../docs/adr/0011-movements-from-the-file.md).

**What differs from the ticket or the spec**

- A Movement that cannot be played (shapes that move differently, a wrong start, bones, morph targets, skewing) is an error for the Cue that plays it, not for the file. Otherwise a file with unrelated animations, shown today without trouble, would stop working.
- Cues use an id, made as for Parts: the animation "Open Lid" is `open-lid`.
- A Movement plays evenly; any easing is in the file. A size of 0 at the start is an error, because nothing can grow from it: ticket 11 must start from a small size.
- `explode` and `assemble` are errors on any Part while a Movement is not at its start, also on Parts it does not move.
- "The same bytes as before" was checked once by hand, on three blocks with `explode`, `xray`, `view` and a label, plain and in `blueprint`: video and Snapshots have the hashes they had before this ticket. No test pins it. The HTML file does change, since it holds the Plugin's code.

**What 09 must know**

- `PartState.pose` is a `PartPose`: a 4 × 4 matrix, column by column, from the closed Assembly to now. Use `pointAt(pose, point)` for points and `placed(box, pose)` for the box around a moved box; three.js takes it through `setPose` in `draw/scene.ts`. Directions, such as a face's normal, have no helper yet.
- Views, labels, Shells and both ways of drawing already read the pose, but only the original look is tested. `placed` gives too large a box for a turned Part, which `clear` and labels may notice.
- The camera still frames where the Parts are at each moment, so it twitches with a spinning Part. In `views.ts`, `play` is not yet among the `shifts` after which `clear` is worked out again.
- `boxAt` in `explode.ts` does not know Movements.
- For `etoki parts`: `movements` in the prepared Model holds each `length`, or the `problem` with it.

## Comments

**23 December 2026, after the review of the branch.** One Snapshot of a Model without Movements did change: the `.excalidraw` file, where the label of a Part is exactly in the middle. It is made in Node, the PNG in a browser, and rounding could put such a label on the left in one and on the right in the other. Since the tie rule in `labels.ts` (`isBelow`) both have it on the same side, that of the PNG, so the new file is the right one. `test/assembly-unchanged-render.test.ts` pins the MP4 and the PNGs, not this file.
