# 02: The voice and Footage pause with the Beat

**What to build:** In a Pause the voice stops in the middle of its word, and Footage stands still with its sound silent. Both continue from there, in step with the picture.

**Blocked by:** 01

**Status:** resolved

- [x] Seam B: the voice stands still while paused, and continues from the same time, not from the Beat's start
- [x] Seam B: Footage shows the exact frame of the paused moment, in an area and on a Part, and plays on from it; its sound stops and returns
- [x] V in a Pause stays silent; on continuing, the voice speaks from where the Beat is, if it is on
- [x] However long a Pause was, the guard against speech that stands still (`STALLED` in `page.ts`) does not take it for a fault
- [x] Skipping, or stepping away, from a Pause leaves no sound playing

## Answer

`page.ts` now tells a running Beat (`running()`: playing and not paused) from one in the middle. The voice stops whenever the Beat stops running (a step, or `setPause`: Space, tap, click and A) and starts again from `position.elapsed` when it runs, so V in a Pause needs nothing more, and `STALLED` starts afresh. Speech that has already ended is not started again (audio told to play at its end may start over). Pictures get both facts (`running` and `middle` in `pictures.ts`): painters get `running`, so Footage stands on the exact frame with its sound off, and a still keeps what lies over it hidden while the Beat is `midway`. Seam B is in `test/voice-presentation.test.ts`, `test/footage-presentation.test.ts` and `test/footage-on-part-presentation.test.ts`.

## Comments
