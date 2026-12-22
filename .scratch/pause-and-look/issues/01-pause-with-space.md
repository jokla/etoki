# 01: Space pauses a Beat, and continues it

**What to build:** While a Beat plays, Space stops its clock and picture at once, and Space again continues from the same moment. Before and after a Beat, Space plays the next one as before; → and Page Down do not change, and skip to the Beat's end also from a Pause. The stage shows the "❚❚ Paused" sign, the Beat outline says how to continue, and the Autoplay button gets an icon that does not look like a Pause.

**Blocked by:** none

**Status:** resolved

- [x] Seam A: a paused position does not move with the clock; continuing goes on from the same `elapsed`; Next settles it; Back, Home and jumps end the Pause
- [x] Seam B: Space in the middle of a movement leaves the picture unchanged, and Space again plays the Beat to its settled frame
- [x] Seam B: → and Page Down behave as before in every phase
- [x] Seam B: sign and outline show while paused, and only then; the sign is legible on a phone, upright and sideways
- [x] C keeps a Pause
- [x] The key table in the README, and the comment at the top of `page.ts`, say what Space does

## Answer

A Pause is `Position.paused` in `player.ts`; `playPause` toggles it on a playing Beat and is `next` otherwise (`tick` and `autoplay` leave a paused position alone). The page does Space in `spacebar()`, writes `data-etoki-paused`, and shows `#paused` over the stage. Seam B is in `test/pause-presentation.test.ts`.

Left to the later tickets: the voice and Footage run on in a Pause, and V turned on in one speaks (02); a tap still skips (03); Autoplay's wait cannot be paused, and turning Autoplay on does not end a Pause (04); pictures are still told that the Beat is running (`phase === 'playing'` in `showLayers`), which 02 has to split from being in the middle.

## Comments
