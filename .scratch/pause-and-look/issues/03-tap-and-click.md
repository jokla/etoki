# 03: A tap or click pauses

**What to build:** While a Beat plays, a tap or a mouse click on the stage pauses it, and another continues. Before and after a Beat a tap still steps on and a click still does nothing. Skipping stays on the Next button and the swipe left.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] Seam B: tap and click follow the spec's table, on the product and beside it
- [x] Seam B: the end of a drag, swipe or pinch neither pauses nor continues
- [x] Seam B: the Next button and a swipe left still skip a playing Beat to its end (`test/cli.test.ts` pins the old tap)
- [x] On a touch screen the outline says "Tap to continue"
- [x] The README says what a tap and a click do

## Answer

`gestures.ts` reports a `press('tap' | 'click')` for a tap or click that did not move; `pressStage` in `page.ts` hands it to `spacebar()`, a click only while a Beat plays. A finger now steps only with a real sideways swipe: a short or downward-short drag, which used to count as a tap, does nothing. A mouse released outside the stage no longer swallows the next click.

Left to ticket 04: in Autoplay's wait a tap still steps on and a click does nothing.

## Comments
