# 05: Taking hold of the product pauses

**What to build:** Dragging, swiping, pinching or using the wheel on the product while a Beat plays, or while Autoplay waits, pauses it and turns or zooms the product. On continuing, the Beat goes on at once and the camera glides back meanwhile. The sign adds "drag to turn" when something on the stage can be turned.

**Blocked by:** 01, 03, 04

**Status:** resolved

- [x] Seam B: each of the four pauses a playing Beat and Autoplay's wait; beside the product, none does
- [x] Seam B: at a Beat's start or end without Autoplay the product turns as before, with no Pause and no sign
- [x] Seam B: continuing moves the Beat on in the same frame as the way back starts, and ends in exactly the Script's picture
- [x] Seam B: taking hold on the way back pauses again, without a jump
- [x] The test "can be turned while it moves, and goes on moving" is replaced, and code that only served that is removed
- [x] "drag to turn" shows only where something can be turned: not without an Assembly, nor over a still
- [x] README and `plugins/3d/DIRECTOR.md` say so

## Answer

In `page.ts`, the `Hold` that `holdAt` returns calls `takeHold` before it turns or zooms, which pauses through `setPause` wherever `canPause` says so. Pressing without moving never gets there, so it stays a tap or click. `StagePictures.turnable` says whether a picture on the stage is shown live by a painter with `byHand`, and the sign adds "drag to turn" then. Nothing in the code served only turning a moving Beat, so only the old test was removed: the hand's offset from a moving camera is still what the way back needs. Seam B tests are in `assembly-presentation.test.ts`.

## Comments
