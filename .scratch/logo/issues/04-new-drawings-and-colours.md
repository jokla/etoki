# 04: New drawings and colours

**What to build:** A new page beside `sensui.html` with three or four refined drawings of icon and word, next to the present one, and three or four colour pairs to switch between. Only the still drawings; the movement comes later.

**Blocked by:** 02

**Status:** resolved

- [x] The weak points in the idea are each tried in at least one drawing: the fish (porthole nearer the middle, taller periscope, longer hull), a place for the stem of the i, and the word spaced by eye with an O no darker than its neighbours
- [x] A drawing of its own for 16 px, shown beside the plain one made small
- [x] Every drawing is shown at 16, 32, 64 and 256 px, in one colour, and on light and dark
- [x] The present teal and pink are one of the pairs; every pair has a contrast of at least 3 on white and on `#14151a`
- [x] All outlines come from one file per drawing, as in `shapes.mjs`, and the word is still made of the same letters as the icon
- [x] The page says in a sentence each what a drawing gains and loses

## Answer

Open [`drawings.html`](../../../spike/logo/sensui/round-2/drawings.html); [`drawings.png`](../../../spike/logo/sensui/round-2/drawings.png) shows every drawing in every colour pair, and `round-2/svg/` has the files.

In three of the four the letters have new roles, because the K was what made it a fish: the **T lies down and is the propeller**, the E is the tower, the K the keel, and the **i stands whole as the periscope**, with the ball on top.

| Drawing | |
| --- | --- |
| **Window** | A long, low hull with a long window. The hull is a tall, narrow O on its side. |
| **Round** | The same parts on a round hull with a round porthole: simplest, but some will see a key or a valve. |
| **Wide** | The same parts with a wide, bold O that need not turn. The longest word. |
| **Tail** | The first version, mended, with its T, K and E where they were and a taller periscope. The stem of the i is the tower. Still a bit of a fish. |

**Recommended: Window.** It is the only one that is a submarine at first sight, also at 16 px, and its word is compact. Take Round if the ball going through a round porthole matters more: in Window it only just fits. Of the colours, stay with **teal and pink**; ink and vermilion, the colours of a scroll and its seal, is the best alternative.

Good to know before picking: with Window, Round or Wide the ball starts on the periscope and is no longer a loose bubble, and the movement (07) has to be made again for the new roles. With Tail most of it can stay. What a drawing looks like to others is only my own judgement; nobody outside has been asked, and look-alikes are ticket 03.

`node spike/logo/sensui/round-2/src/build.mjs` makes the page, the overview and the SVG files; `check.mjs` beside it checks contrast, the same outlines in icon and word, no slits in the closed picture, and that the O is no darker than its neighbours.

## Comments
