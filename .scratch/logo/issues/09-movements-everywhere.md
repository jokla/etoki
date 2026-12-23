# 09: Movements everywhere a Part is used

**What to build:** All that today knows only how far a Part has slid also knows how it is turned and how large it is.

**Blocked by:** 08

**Status:** resolved

- [x] All nine Styles draw a moved Part right: faces, lines, tone and shadow. Seam B covers one Style with lines and one without
- [x] Shadows of turned Parts have no false stripes in any Style; the author sees a sheet of all nine
- [x] Labels point at the moved Part, and views, `clear`, Shells and Footage on a Part work with it
- [x] The camera while a Movement plays, as in the spec: the Movement never leaves the picture, and the camera's way has no jolt (Seam A, on a spinning Part)
- [x] Presentation: a Movement plays live, pauses, continues, and going back shows its start; the product can be turned by hand meanwhile
- [x] `etoki parts` lists the file's Movements with their lengths
- [x] `plugins/3d/DIRECTOR.md` and the README say how to use them, and what they cannot do

## Answer

**Where things are** (`plugins/3d/src`): `space.ts` has the space a turned Part takes up, `sweep.ts` where a Movement takes all Parts, `follow.ts` the calm way of the camera, the floor and the light beside it. Tests: `test/assembly-movement-everywhere.test.ts` (Seam A); Seam B in `assembly-movement-render`, `footage-on-part-render`, `assembly-sheet-render` and `assembly-presentation`. `assembly-unchanged-render.test.ts` pins the bytes of a Model without Movements to those of commit 3d2616a, before ticket 08, plain and in `blueprint`.

**Still open: the author sees the sheet.** It is [styles-movements.jpg](../../../docs/research/images/styles-movements.jpg): a box with a hinged lid, two gears and a knob that grows, in all nine Styles. I looked at the lid at nine angles in `plain`, `watercolour`, `aurora` and `diorama`, at three in the other five and at four in the original look, and found no false stripes.

**What differs from the ticket, or may surprise**

- A Part that a Movement turns carries its outermost points (`hull`) in the prepared Model. Without them a gear that spins in place would seem to grow and shrink.
- The camera may stand back a little further than needed, to get there more calmly. A quick, far-reaching Movement still makes it hurry, for the Movement must not leave the picture. A `view` during a Movement leaves from where the camera is moving, not from a stop.
- With one Part in view, only that Part is kept in the picture. Which Parts fade in front of it is worked out for the Movement's end.
- The label of a Part that another keeps passing in front of changes its place each time.
- By hand, a product is turned in a Pause, as before: taking hold of it stops the Movement, and it goes on afterwards.
- **Not from Movements, and left alone:** in `aurora`, the glow around Parts is cut off where the floor ends. A tall product, or a low camera, shows it on a closed Assembly too. Mending it changes the bytes of existing pictures. The same goes for thin lines around shallow steps, such as a gear's hub, which break up at some distances.
- Also mended: the Presentation drew an unchanged picture roughly, and then again sharp, when a Beat began right after another drawing. That is what made "draws it once while a Beat plays" fail now and then.
- `presentation-resolution.test.ts`, "gets fewer pixels than the frame has in a Style", takes 17 s alone and can pass its limit of 60 s on a busy machine. It does so with the Presentation's code from before this ticket too; left as it is.

**What 11 must know**

- Put the page's camera moves in `view` Cues beside `play`. With `perspective: false` the camera follows a Movement in the same way.
- The camera frames the boxes around the Parts at the start and the end; `check.mjs` must compare with that framing, not with the page's.
- After `play open back` the picture is the same bytes as before; tested in two Styles and in the original look.

## Comments

**23 December 2026:** the author saw the sheet of nine Styles and approves it.

**23 December 2026, after the review of the branch.**

- `hull` is now called `outermost`, for the glossary keeps "hull" from being mixed up with Shell.
- A Movement may also begin while the camera is on its way to a view. The place it comes from then makes room as well (`leaves` in `views.ts`).
- When a Part goes out so fast that even hurrying (0.15 s) would not keep it in the picture, the camera now takes at least 0.3 s, and the Part may be outside for that long. Before, it stood back up to ten times too far for the whole Movement (`rise` in `follow.ts`).
