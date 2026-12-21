# 01: Tracer bullet: Footage in one Beat to an MP4

**What to build:** A fixture project with one `footage` instance and one Beat goes all the way through: the first `{clip play}` Cue plays the file and the MP4 shows it, with an SVG callout over it. This creates the picture layer: a Component can declare a picture, with an async step to open files and a synchronous draw; the frame becomes ordered SVG and picture layers; the render page composites them. The video file reaches the page from the local server. Marks come in 02.

**Blocked by:** none

**Status:** resolved

- [x] Seam A: a stage without pictures gives exactly the SVG it gave before
- [x] Seam A: layers follow stage order, and the caption band is last
- [x] Seam B: with a clip that shows its frame number, sampled output frames hold the expected clip frame
- [x] Seam B: `appear`, `hide`, `dim` and `focus` on the Footage instance show in the pixels
- [x] Seam B: two renders are byte-identical, and existing tests pass unchanged

## Comments

Built. `Component.picture` gives the picture as plain data; `src/picture/` holds the painters, loaded only by the render page. `layerRenderer` gives the frame as ordered layers.

- **Checked against the last commit:** three fixtures without pictures (`one-beat`, `graph`, `two-chapters`) give the same bytes for every video, clip, poster, Snapshot, VTT and timeline file. The Presentation's HTML differs only because it embeds Etoki's code; it carries no video decoder.
- **Speed:** a 1080p recording with one keyframe in 20 s renders at about 10 ms per frame, because frames are read as a stream instead of each from its keyframe.
- **Decided here:** `dim` on Footage fades it and `appear` brings it back; shapes listed after Footage may lie over it. Both are in the spec.
- **Earlier than planned:** `check` already reports a missing file (02), and PNG Snapshots and Chapter posters already show the picture (04).
- **Not yet:** the Presentation (03) and SVG and Excalidraw Snapshots (04) leave the Footage out without saying so. A file that is not H.264 MP4 is only found by `render`, not `check` (02).
