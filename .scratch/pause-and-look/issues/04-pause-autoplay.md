# 04: Pause Autoplay, also in its wait

**What to build:** With Autoplay on, its wait at the end of a Beat can be paused like a playing Beat. Autoplay stays on, and continuing goes on with what was left of the wait.

**Blocked by:** 01, 03

**Status:** resolved

- [x] Seam A: a paused wait does not count down, and continues with the same seconds left
- [x] Seam B: Space, a tap and a click pause and continue the wait; → plays the next Beat at once
- [x] Turning Autoplay on ends a Pause; turning it off in a paused wait leaves a settled Beat, with no sign
- [x] The last Beat, which has no wait, cannot be paused at its end

## Answer

`canPause` in `player.ts` says where Space pauses: a playing Beat, and with Autoplay on the wait after any Beat but the last. `playPause` takes whether Autoplay is on, and `autoplayTurned` gives the position after turning it on or off. In `page.ts`, `setPause` draws a position whose Pause may have started or ended.

## Comments
