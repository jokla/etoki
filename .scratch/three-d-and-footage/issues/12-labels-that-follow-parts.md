# 12: Labels that follow their Parts

**What to build:** Labels are SVG over the picture, with leader lines to their Parts. They appear and hide by Cue, follow the camera and the explosion, and do not overlap each other.

**Blocked by:** 09, 10

**Status:** resolved

- [x] Seam A: each label's line ends on its Part at any time
- [x] Seam A: labels do not overlap in the settled frame
- [x] Snapshots keep labels as editable text over the image

## Comments

- **Cues:** `{part label}` / `{part label off}` on one Part, `{device label}` / `{device label off}` on all; the later Cue wins, with an optional duration. `src/labels.ts` (`labelsShown`, `placeLabels`, `checkLabel`).
- **Drawing:** the Component's `draw` returns the labels (a group with role `over-picture`, one `part-label` group each: line, dot, box, text). They carry no Part id, so they do not change Element boxes or `focus`. `assemblyAt` is only worked out when a label is shown.
- **Anchor:** the middle of the Part's moved box if no solid other Part's box (opacity × clear × (1 − xray) > 0.5) is in the way, else the seen point of its box's camera-facing sides nearest the middle. None seen, behind the camera, or hidden: no label. Labels fade near the picture's edge. It works on boxes: for a hollow or L-shaped Part the middle may be air.
- **Layout:** columns left and right of the product's projected box, or rows above and below, whichever has more room; side by where the anchor is; 1D packing keeps order and spacing; too many shrink the words. A label that would sit over its own anchor moves aside. Switching columns/rows or side can make a label jump during a camera move.
- **Presentation (core):** `StagePictures.follow` hides `[data-etoki-id=<instance>] [data-etoki-role="over-picture"]` while the canvas is turned by hand or gliding back, shows an error, or shows a still while the Beat plays. Documented on `Component.picture`.
- Tests: `test/assembly-labels.test.ts` (A), `test/assembly-labels-render.test.ts` (B: Snapshots and Presentation). Looked at 1280×720 settled frames of a six-Part product (closed, open, side, Part view) and 14 layers: readable, apart, lines on the Parts.
