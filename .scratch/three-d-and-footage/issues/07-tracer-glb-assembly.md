# 07: Tracer bullet: a GLB Assembly to an MP4

**What to build:** The `plugins/3d` package with the `3d/assembly` Model type and Component. A small GLB appears, lit and framed, on the theme's background. Prepared geometry is merged by Part and material and compressed.

**Blocked by:** 06

**Status:** ready-for-agent

- [ ] Seam B: the Assembly's pixels are where expected in a 320×180 frame
- [ ] Seam B: two software renders are byte-identical
- [ ] A project that does not use the Plugin has no three.js in its output
- [ ] Merging does not change the picture and leaves at most one piece per Part and material
