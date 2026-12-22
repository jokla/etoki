# 04: Pause Autoplay, also in its wait

**What to build:** With Autoplay on, its wait at the end of a Beat can be paused like a playing Beat. Autoplay stays on, and continuing goes on with what was left of the wait.

**Blocked by:** 01, 03

**Status:** ready-for-agent

- [ ] Seam A: a paused wait does not count down, and continues with the same seconds left
- [ ] Seam B: Space, a tap and a click pause and continue the wait; → plays the next Beat at once
- [ ] Turning Autoplay on ends a Pause; turning it off in a paused wait leaves a settled Beat, with no sign
- [ ] The last Beat, which has no wait, cannot be paused at its end

## Comments
