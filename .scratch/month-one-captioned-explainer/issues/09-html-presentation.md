# 09: HTML Presentation

**What to build:** `etoki render` writes one self-contained offline HTML file that embeds the compiled scene, the frame function and the fonts, and draws frames live as SVG. Arrow keys step Beat by Beat (play the Beat, then hold), back jumps to the previous Beat's settled frame, a Chapter list allows jumps, a presenter view shows the narration as speaker notes, and captions can be toggled.

**Blocked by:** 02

**Status:** ready-for-human

- [x] Seam B: the Presentation is a single file with no external references
- [x] Seam B: opened in headless Chromium, it loads without console errors; pressing the next-Beat key advances to the next Beat's settled frame (checked via the frame's state attributes)
- [ ] Back, Chapter jump, notes and caption toggle work when checked by hand in Chrome and Firefox (recorded in the ticket's comments)

## Comments

- 2026-11-30: Built and merged on month-one-captioned-explainer. The unticked box needs a person.
