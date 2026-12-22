# 02: The voice and Footage pause with the Beat

**What to build:** In a Pause the voice stops in the middle of its word, and Footage stands still with its sound silent. Both continue from there, in step with the picture.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Seam B: the voice stands still while paused, and continues from the same time, not from the Beat's start
- [ ] Seam B: Footage shows the exact frame of the paused moment, in an area and on a Part, and plays on from it; its sound stops and returns
- [ ] V in a Pause stays silent; on continuing, the voice speaks from where the Beat is, if it is on
- [ ] However long a Pause was, the guard against speech that stands still (`STALLED` in `page.ts`) does not take it for a fault
- [ ] Skipping, or stepping away, from a Pause leaves no sound playing

## Comments
