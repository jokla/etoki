# 03: Pictures and Footage in the Presentation

**What to build:** The Presentation shows picture layers between its SVG layers and plays Footage as it steps. Files are embedded, so it stays one HTML file. Above 25 MB `render` warns and lists the largest items. `presentation.footage: files` writes the files next to the HTML instead.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Seam B: stepping plays the Footage to its Mark and freezes; stepping back shows the earlier settled frame
- [ ] Seam B: the default file has no external references
- [ ] Seam B: with `footage: files` the HTML opens from disk and plays the file beside it
- [ ] The size warning names the largest items
- [ ] By hand: smooth in Chrome and Firefox (recorded in Comments)
