# 03: Pictures and Footage in the Presentation

**What to build:** The Presentation shows picture layers between its SVG layers and plays Footage as it steps. Files are embedded, so it stays one HTML file. Above 25 MB `render` warns and lists the largest items. `presentation.footage: files` writes the files next to the HTML instead.

**Blocked by:** 02

**Status:** resolved

- [x] Seam B: stepping plays the Footage to its Mark and freezes; stepping back shows the earlier settled frame
- [x] Seam B: the default file has no external references
- [x] Seam B: with `footage: files` the HTML opens from disk and plays the file beside it
- [x] The size warning names the largest items
- [x] By hand: smooth in Chrome and Firefox (recorded in Comments)

## Comments

- The Presentation plays Footage with a `<video>` element drawn onto a canvas, not with the renderer's decoder. A page opened from disk may show a video file next to it but not read its bytes, which `footage: files` needs; it also works in browsers without WebCodecs.
- For the issue that puts Footage on a Part: WebGL refuses a video from a file next to a page opened from disk. With `footage: files` such Footage has to be embedded anyway, or `check` has to refuse it.
- Videos go into `<script>-footage/` next to the HTML, so they cannot collide with the video and Chapter clips Etoki writes. When one is missing, the picture says which file to keep next to the HTML.
- `etoki preview` always embeds.
- Smoothness, measured on the 1080p camera demo with a 60 fps screen clock, opened from disk, in Chrome 159 and Firefox 154, embedded and with `footage: files`: no dropped frame, no backward jump, every Beat freezes on its Mark, stepping back shows the earlier frame in about 20 ms. Both ran without a window; nobody has watched it yet. Safari and phones are untested.
- Found while doing 04 and 05: a browser may report a seek as finished before the frame can be drawn, which left about 3% of opened pages blank or on the wrong frame. The painter now waits for the frame to be presented (`requestVideoFrameCallback`). Under load in Chromium: 417 opens and 1668 steps, none wrong, a settled picture after about 20 ms.
