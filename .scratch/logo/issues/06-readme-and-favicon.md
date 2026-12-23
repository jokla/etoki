# 06: README and favicon

**What to build:** The chosen SVG files in `logo/`, the word at the top of the README, and the icon in the tab of the Presentation and the preview.

**Blocked by:** 05

**Status:** resolved

- [ ] The chosen drawing, First, gets what it lacks: a drawing for 16 px in which K and E can still be told, and a word spaced by eye with an O no darker than its neighbours. The icon itself does not change
- [x] `logo/` holds icon, small icon and word, each in colour, for dark backgrounds and in one colour, with the source they are made from and one command that makes them
- [x] The README shows the word on a light and on a dark GitHub page (`<picture>`), with a text alternative
- [x] Presentation and preview have the small icon as favicon, inside the HTML file: no request, and it works offline
- [x] Seam B: both pages have the icon, and the Presentation still makes no request to the network
- [x] Videos and Snapshots are the same bytes as before

A Presentation belongs to whoever made it, so its tab showing Etoki's icon is a choice the author may overrule.

## Answer

**23 December 2026.** `node logo/src/build.mjs` makes the nine SVG files in `logo/`, and `src/presentation/favicon.ts`, the only part of the logo in the package. The outlines are in `logo/src/shapes.mjs`, with the same names as in the spike, so tickets 07 and 11 can add to them.

![The small icon and the word, beside the old ones](../06-small-icon-and-word.png)

- **Icon:** the same bytes as in the spike.
- **Small icon:** drawn on whole pixels and filling the 16 px square. The ball is almost 4 px wide instead of less than 2; the K's arms and the E's three legs can be told apart. The legs are longer than in the icon.
- **Word:** spacing only, 5.5, 2, 5 and 4 instead of 5 everywhere. For ticket 07: `row` in `shapes.mjs` has the new places.
- **Favicon:** it takes the colours for dark in a browser set to dark. The preview's page of problems has it too.
- **Videos and Snapshots:** compared for the `two-beats` fixture before and after: only the HTML file differs, and `dist/page.js`, which draws the videos, is the same.

**The first box is open for its last words.** The O is as dark as it was: 0.74 when blurred as in round 2, the same as the K, but more than the T (0.54). Its hole is the porthole, so a lighter O means a larger porthole in the icon, or an O that is no longer the hull. The other parts of that box are done.

Not tried: the README on GitHub itself, and the tab icon in Firefox or Safari.

## Comments
