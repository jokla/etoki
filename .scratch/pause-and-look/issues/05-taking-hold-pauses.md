# 05: Taking hold of the product pauses

**What to build:** Dragging, swiping, pinching or using the wheel on the product while a Beat plays, or while Autoplay waits, pauses it and turns or zooms the product. On continuing, the Beat goes on at once and the camera glides back meanwhile. The sign adds "drag to turn" when something on the stage can be turned.

**Blocked by:** 01, 03, 04

**Status:** ready-for-agent

- [ ] Seam B: each of the four pauses a playing Beat and Autoplay's wait; beside the product, none does
- [ ] Seam B: at a Beat's start or end without Autoplay the product turns as before, with no Pause and no sign
- [ ] Seam B: continuing moves the Beat on in the same frame as the way back starts, and ends in exactly the Script's picture
- [ ] Seam B: taking hold on the way back pauses again, without a jump
- [ ] The test "can be turned while it moves, and goes on moving" is replaced, and code that only served that is removed
- [ ] "drag to turn" shows only where something can be turned: not without an Assembly, nor over a still
- [ ] README and `plugins/3d/DIRECTOR.md` say so

## Comments
