# 14: GPU rendering as an option

**What to build:** `output.renderer: gpu` and `--gpu` render on the graphics card. The default stays software. `timeline.json` records which was used and `render` warns that GPU files are not reproducible elsewhere.

**Blocked by:** 07

**Status:** ready-for-agent

- [ ] The default gives the same bytes on a machine with and without a graphics card
- [ ] If no graphics card can be used, `--gpu` says so and stops; it never falls back silently
- [ ] `timeline.json` records the renderer
