# 06: Labels come back on a turned product

**What to build:** Labels fade out when the product is turned or zoomed by hand and, once it has rested for 0.3 s, fade in at places that fit the new view. On the way back they fade out, and return once the camera is back.

**Blocked by:** none. It works at the end of a Beat without a Pause, and in a Pause once 05 is done.

**Status:** resolved

- [x] Seam A: labels for a turned camera point at their Parts, and one whose Part cannot be seen is left out
- [x] Seam B: at rest after a drag, the labels show at other places than the Script's; while turning, and on the way back, they do not
- [x] Seam B: back at the Script's camera, the stage is exactly what it was before
- [x] Over a stand-in still in the middle of a Beat, labels stay hidden, also in a Pause
- [x] Core knows nothing of cameras or labels; what it offers Plugins is documented where `ByHand` is
- [x] Nothing is laid out or drawn while nothing changes
- [x] Videos and Snapshots are the same bytes

## Answer

A painter may offer `ByHand.shown()`: the picture's data as last drawn, where the hand made it differ. Once the picture has rested for 0.3 s, `StagePictures` has the Component draw its `over-picture` groups again for it (`DrawContext.shown`, `overPictureRenderer` in `frame.ts`) and fades them in; fading takes 0.2 s. `StagePictures.show` takes a `BeatClock` (running, paused, or between); what lies over a picture is `OverPicture`'s (`over-picture.ts`). Tests: seam A in `assembly-labels.test.ts`, seam B in `assembly-presentation.test.ts` and `assembly-labels-render.test.ts`. Videos and Snapshots: the frame function is unchanged without `shown`, and the tests that pin output pass unchanged.

## Comments
