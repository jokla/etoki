# 07: The movement, refined and picked

**What to build:** The movement of the chosen drawing on a new page beside the earlier ones, for the author to compare and pick.

**Blocked by:** 05

**Status:** resolved

- [x] The K no longer covers E, T or O while the word forms; a new line in `check.mjs` measures it
- [x] The author's five remarks in the idea still hold, and all of `check.mjs` passes
- [x] It takes 2 to 4 s, plays backwards, and ends on exactly the icon
- [ ] Its frame times are measured in a visible browser with a graphics card, and written here with the machine; what was not tried on a phone or slow laptop is said
- [ ] The author played it on a computer and a phone, and picked it

## Answer

**23 December 2026.** For the author: open [`movement.html`](../../../spike/logo/sensui/round-3/movement.html) on a computer and a phone, play both, and pick. I recommend **Refined**.

![Twelve moments of each](../../../spike/logo/sensui/round-3/moments.png)

**What changed**

- The K goes behind the hull instead of in front of it, and comes out on the other side, at its place. It has the longest way, so it leaves first, as the ball goes through the porthole.
- The i swings a little wider and lower, to make room for the K, and sets off earlier. It arrives when it did.
- T and E are called back a few hundredths of a second earlier. The bubble flattens a moment sooner before it leaves.
- The word has the new spacing, and at the end it is exactly straight; before, a trace of the rocking was left.
- The rest is as it was: 3.3 s, the dive, each letter's own movement, the way of the ball, the camera.

**The numbers** (`node spike/logo/sensui/round-3/src/check.mjs`, all lines pass)

| | First | Refined |
| --- | --- | --- |
| Most the K covers of E, T, O while the word forms | 41, 0, 44 % | 0, 0, 0 % |
| How long it covers any of them | 0.36 s | never |
| Every letter at least 90 % uncovered from | 2.24 s | 2.02 s |
| Way of the ball, in % of the height (at most 260) | 238 | 236 |

At about 2.1 s the O is seen from its edge, in both: that is the hull's spin.

**No second movement is offered.** One was tried, in which the K shrinks and follows the ball through the porthole. The K became a speck there, and the drawing was chosen for its visible K; it also took attention from the ball.

**How smooth it is: the box is open.** No window was opened, as someone was using this computer. In Chromium without a window, on its graphics card (Ryzen 9 9950X3D, GeForce RTX 5080, canvas 1230 x 558), twelve seconds of playing gave 721 frames 16.7 ms apart, none late, with 0.2 ms of the page's own work each; an earlier run had 2 late ones in 719. That says nothing about a slower machine. To measure it in a visible window, for about 15 s: `node spike/logo/sensui/round-3/src/frames.mjs`; that way of running it has not been tried. Nor was a real phone or a slow laptop: the phone layout was only looked at in a page 375 wide.

**For ticket 11:** `pose(t)` in `round-3/src/movement.mjs` gives the place, turn (quaternion) and size of the six Parts, and runs in Node without three.js or a page. The camera (`view`) and the centre lines (`lines`) are apart from it. The ball is stretched along its own x axis, so nothing is skewed; the least size is 0.64, and no Part is seen to turn more than 28 degrees between two samples at 60 a second.

## Comments

**23 December 2026, the author picks Refined**, with one fault to mend: the ball snapped to another place as the view went to 3D. Its way began 16 units from where the bubble was, so it jumped there within one frame at 0.44 s; the first movement does so too. Now it leaves from where it is, at the speed it has, and it no longer flattens before that. `check.mjs` has a new line that no Part jumps. Which devices the author played it on is not known, so that box and the frame times stay for ticket 13.

**Later that day:** the author likes the ball now, and wants no dashed axes while it passes through the porthole. All three centre lines are gone from Refined.
