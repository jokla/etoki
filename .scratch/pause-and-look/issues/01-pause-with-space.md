# 01: Space pauses a Beat, and continues it

**What to build:** While a Beat plays, Space stops its clock and picture at once, and Space again continues from the same moment. Before and after a Beat, Space plays the next one as before; → and Page Down do not change, and skip to the Beat's end also from a Pause. The stage shows the "❚❚ Paused" sign, the Beat outline says how to continue, and the Autoplay button gets an icon that does not look like a Pause.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] Seam A: a paused position does not move with the clock; continuing goes on from the same `elapsed`; Next settles it; Back, Home and jumps end the Pause
- [ ] Seam B: Space in the middle of a movement leaves the picture unchanged, and Space again plays the Beat to its settled frame
- [ ] Seam B: → and Page Down behave as before in every phase
- [ ] Seam B: sign and outline show while paused, and only then; the sign is legible on a phone, upright and sideways
- [ ] C keeps a Pause
- [ ] The key table in the README, and the comment at the top of `page.ts`, say what Space does

## Comments
