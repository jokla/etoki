# 03: The drawn icons in the logo's colours

**What to build:** The author's infographic Plugin in `examples/what-is-etoki`, with its scenes in the logo's Style, and the original's Beats 1, 2 and 4 to 7 as Chapters of the showcase.

**Blocked by:** 01

**Status:** resolved

- [x] Copied from `~/my-video/infographic-plugin` with nothing else of that project, and named in `SOURCES.md`
- [x] Icons, tiles and arrows take their colours from the Style's tones, not from fixed ones. One colour keeps one meaning throughout: the Script, the video
- [x] White shapes keep their outline. Find out whether the fault is Etoki's: if any Plugin would meet it, fix it there, with a test
- [x] New icons in the same hand: a process, a machine, an idea, a photo, a video as something that goes in
- [x] Narration and Cues as in the spec; `close` leaves the centre free for the logo
- [x] Every settled frame looked at, for overlaps and for the free top right corner

## Comments

The lost outline is how a Style draws every filled box, Etoki's own included, so it cannot tell a wanted outline from a default one. The icons draw theirs as a shape of its own, and the README tells Plugin authors to. A photo uses the icon that was there (`picture`).
