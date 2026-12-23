# 11: Sensui as an Assembly

**What to build:** `logo/sensui.glb` with six Parts and the Movement `open`, made from the chosen outlines and the chosen movement, and a Model for it.

**Blocked by:** 07, 09, 10

**Status:** resolved

- [x] One command makes the SVG files and the GLB from the same source; running it twice gives the same bytes
- [x] Closed and seen from the front it is the icon, within the limit `check.mjs` has; open, its letters are the word
- [x] `play open` and then `play open back` ends on exactly the picture it began with
- [x] A sheet of all nine Styles, closed, half open and open, in which the word can be read in each
- [x] Side by side with the page at the same moments, differences are named, but not the centre lines, which the author does not want

## Answer

**23 December 2026.** `node logo/src/build.mjs` now also makes `logo/sensui.glb` (108 KB) from the outlines and from `pose(t)`, sampled 60 times a second. The chosen movement moved to `logo/src/movement.mjs`; the page of round 3 plays it from there, so a change reaches both once both are built. After a change to the movement: that build, `npm run build`, then `node logo/src/check.mjs` and `node logo/src/sheet.mjs styles` (or `page`).

![Closed, half open and open in the nine Styles](../11-nine-styles.jpg)

**For ticket 12.** Copy `logo/sensui.glb` and `logo/sensui.yaml` (the Model) to `models/`, and `logo/style.yaml` to `styles/`. The Model has the views `front`, `open` and `word`. The Cues that follow the page's camera:

| Cue | When | |
| --- | --- | --- |
| `{logo view front 0s}` | first word of the Script | the icon |
| `{logo play open}` | the word it opens on | 3.3 s |
| `{logo view open 1s +0.3s}` | the same word | from the side while the ball goes through the porthole, at 1.36 s |
| `{logo view word 1.1s +1.6s}` | the same word | the word, a little from the side; `front` instead gives it flat |

The Beat must go on for 3.3 s after that word. To close: `{logo play open back} {logo view front}`; the picture is then the same bytes as at the start. Only the end of the closing was checked; nobody looked at how it moves.

**The match** (`logo/src/check.mjs`): drawn without light, 0.57 % of the inked pixels differ from `icon.svg` when closed and 0.84 % from `word.svg` when open; the limit is 1. In the logo's own colours it is 1.75 and 1.97 %, because the ball is shaded there.

**Beside the page** ([sheet](../11-page-and-assembly.jpg)), what differs:

- The closed icon is larger, and it gets smaller during the first half second; the page keeps it small from the start.
- The ball is shaded when closed too, and its light side is paler. The page shades it only once it opens.
- Sides are lighter teal, not greyish, and a face that turns to the right gets lighter: the O and the K for a moment around 2 s.
- White edges are only within a letter, not where one letter stands before another.

**The Styles.** The word can be read in all nine. Where a Style does the logo no good:

- `blueprint`: the weakest. Thin lines on blue, the ball is only a ring, and dashed hidden edges clutter the closed icon.
- `transit`: faces turn white and back to blue as they turn, which flashes, and the ball is half white.
- `aurora`: the glow around the icon goes as soon as the camera leaves the front. That is the fault with the floor that ticket 09 named.
- `overprint`: the colours are the other way round, pink letters and a navy ball.
- In most of them the hull throws a shadow on the legs of the E, so the closed icon is not one flat colour.

**Mended in the 3D Plugin**, each with a test, none for the logo only:

- Without perspective, faces with long thin triangles got broken lines on them in a Style.
- While a Movement plays, the camera went by the box around all Parts, which is mostly empty from a corner, and came back in as late as it had to go out early. The logo was about 0.6 as large as on the page. This changes how other Movements are framed too.
- The label of a Part exactly in the middle could jump to the other side.

Not tried: a Presentation of it, on a phone or otherwise, and playing the video at full speed. The motion was judged from frames 0.1 s apart.

## Comments

**23 December 2026, after the review of the branch.** `logo/` no longer needs the spike. `sheet.mjs page` is now `node spike/logo/sensui/round-3/src/beside.mjs`, and the checks of the movement itself moved from the spike to `logo/src/check.mjs`.
