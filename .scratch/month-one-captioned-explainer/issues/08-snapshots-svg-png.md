# 08: Snapshots as SVG and PNG, and `etoki snapshot`

**What to build:** Beats marked as Snapshots export their settled frame as SVG and PNG (PNG rasterised in the same pinned browser). `etoki snapshot <script> [name…]` exports only the Snapshots, without rendering video, so refreshing doc images is fast. The SVG is self-contained (fonts embedded) so it renders in GitHub Markdown and PDFs.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Seam B: Snapshots named after the Beat or by explicit name are written as SVG and PNG
- [ ] `etoki snapshot` with names exports only those; an unknown name is reported
- [ ] The SVG has no external references
- [ ] `etoki snapshot` on the example is much faster than a full render
