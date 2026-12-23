# Idea: Sensui, the logo of Etoki

Status: resolved
Type: prototype

The author chose this logo on 23 December 2026, after several rounds with other ideas. The choice is made; what is open is how to refine it, and where it goes. Everything needed is in this file and in [`spike/logo/sensui`](../../../spike/logo/sensui).

![Twelve moments of the opening](../../../spike/logo/sensui/moments.png)

## What it is

A small submarine that is the name **ETOKi** in disguise. Closed, it is a flat icon. It opens like an exploded-view drawing, its pieces turn out to be letters, and they line up as the word. Played backwards, it is exactly the icon again.

| Letter | In the submarine |
| --- | --- |
| O | the hull; its hole is the porthole |
| T | the periscope |
| K | the screw |
| E, on its side | the keel |
| i | its stem hides behind the hull; its dot is an air bubble |

*Etoki* (絵解き) is explaining pictures. *Sensui* (潜水) is diving: going deep into a subject and opening it up. Sensui is a working name for the logo, not a name for the product.

## What it has to do

From the author's brief:

- **The icon** is whole, simple and intentional. It works at 16 px, in one colour, on light and on dark.
- **The word** can be read at once, with the letters facing the viewer.
- **The opening** is a real mechanism with character, not parts that only slide apart. Parts may turn, bounce, grow and shrink. It takes 2 to 4 s, plays backwards too, and ends on exactly the same icon.
- **Another Style** may change its colours and textures, so it must not depend on one colour, on gradients or on fine detail.
- **It is its own.** Name the closest existing logos honestly.

## What the author said along the way

Keep to these. The first two were said about other logos in the same series, the rest about Sensui.

1. A middle where little happens is "too basic and slow".
2. The ball should go through the hole of the O.
3. At the end, O and K should move a bit too, like the other letters.
4. The arc of the ball should be a bit shorter.
5. The letters should have "a more continuous motion when they explode instead of only the ball moving".

Points 3 to 5 are done in this version, and `check.mjs` guards them. For another logo the author also asked for no bouncing ball. That was not said of Sensui, whose ball still makes one small bounce as it lands.

## How it is now

**Movement**, 3.3 s. Closing is the same movement backwards, a little faster (2.7 s).

| Time | |
| --- | --- |
| 0 to 0.44 s | It dives a little and comes up fast. The screw is turning and the bubble rises. |
| 0.44 to 1.36 s | The ball leaves and curves round to the front. The letters are pushed out and drift on, each with a movement of its own: the screw spins, the periscope looks round, the keel rocks, the i tumbles, the hull rolls. |
| 1.36 s | The ball goes through the porthole, and the hull spins once. |
| 1.5 to 2.5 s | The letters are called back into the word: T, E, O, K, i. The hull shrinks from 28 to 18, the size of a letter. |
| 2.3 to 3.3 s | They rock into place one after another, like a wave. The ball lands on the i at 2.56 s. |

**Colours**, with their contrast on white and on near-black (`#14151a`):

| | Letters | Ball |
| --- | --- | --- |
| Light | `#0b5876`, 7.9 | `#e23f6a`, 4.1 |
| Dark | `#6cc6e6`, 9.4 | `#ff6f93`, 6.9 |

**Letters** are drawn, not a font: 36 high, with 5 between them.

## The files

In [`spike/logo/sensui`](../../../spike/logo/sensui):

| File | |
| --- | --- |
| `sensui.html` | Open this first. It plays the logo, with a slider, five looks and the icon at real sizes. Works offline. |
| `svg/` | Icon and word, each in colour, for dark backgrounds and in one colour |
| `src/shapes.mjs` | Every outline, place and colour. The SVGs and the 3D pieces are both made from it, so they cannot drift apart. |
| `src/sensui.js` | The movement, a pure function of the time. The numbers to play with are at the top. |
| `src/engine.js` | The small three.js stage it is drawn on |

After `npm install` and, for a browser, `npm run build && node dist/etoki.mjs setup`:

```bash
node spike/logo/sensui/src/build.mjs
```

```bash
node spike/logo/sensui/src/check.mjs
```

```bash
node spike/logo/sensui/src/sheet.mjs Colour 1.9,2.0,2.1,2.2 out/sheet.png
```

`build` writes the page and the SVGs. `check` takes a few seconds and fails when the closed object is no longer the icon, something leaves the frame, the letters stand still, the ball's way gets long, or a colour gets too weak. `sheet` puts any moments side by side, which is the quickest way to see a movement without playing it.

## 1. Refine it

What is still weak, the most important first. The ideas are only starting points.

- **It can be read as a fish**, with the K as its tail and the porthole as its eye. Try the porthole nearer the middle, a taller periscope or a longer hull. Show the icon alone to someone who does not know it, and ask what they see.
- **The i cannot be seen in the icon.** Only its dot can, so four letters and a ball make the picture. Is there a place where the stem would be a part of the submarine?
- **The K gets in the way.** Around 2.0 s it crowds E and T, and it covers part of the O until about 2.3 s, just when the word should become readable.
- **The word is not yet spaced by eye.** All gaps are 5, so the one between T and O looks wider than the others. The O, with its small hole, is darker than its neighbours.
- **At 16 px** the ball is less than 2 pixels wide. A drawing of its own for that size may be better.
- **How smooth it is** was never measured. It was made from stills and numbers, in a browser without a graphics card. Try a phone and a slow laptop, and ask the author how it feels.

**Look-alikes.** No image or trademark search has been made. Do both before anything is final, for submarines and for fish. From memory, only submarine icons in general come close.

## 2. Make it with Etoki

The page draws the logo with code of its own. To show it in an explainer, in all nine Styles, it has to become an Assembly with six Parts. Two things stand in the way (checked in `plugins/3d` on 23 December 2026):

- **A Part can only slide.** `explode` changes where it is, not how it is turned or how big it is (`src/state.ts`). In Sensui the E is turned by 90 degrees, the K by 180, and the O changes size, so sliding alone never gives the word.
- **The camera has perspective** (`src/draw/scene.ts`). Pieces at different depths then come out at different sizes, so the front view is not quite the icon. The page has none.

| Way | For | Against |
| --- | --- | --- |
| **A. Let Parts turn and change size** in the 3D Plugin | Real products could use it too, and all Styles work | A new action in the Script format, which is hard to remove later |
| **B. Use it as Footage**, a video made from the page | Works today | One look, whatever the Style |

The leaning is B for a first intro, and A only if turning Parts is wanted for products as well. For A, other rounds of the logo tried a patch that gives each Part a turn and a size: `spike/logo/deprecated/carved/open.patch`. It is a trial, made for one logo.

## 3. Put it to use

The README has no logo, and neither the Presentation (`src/presentation/html.ts`) nor the preview (`src/preview/server.ts`) sets a favicon. These need only the SVGs, not part 2.

## Questions for the author

- Where should it be seen first: README, favicon, or the start of videos?
- Are teal and pink the colours of Etoki, or only of this drawing?
- `examples/what-is-etoki` opens with an earlier logo, the riddle, and its story is told around it. Does Sensui replace it there?
- Is it all right if some people see a fish?

## A small start

Part 1 only. Change the drawing first, then the movement. Put the new version on a new page next to `sensui.html`, so that the author can compare; that is how all rounds went. It is done when `check.mjs` passes, the look-alikes have been searched, and the author has picked the final icon, word and movement. Then part 3, and part 2 as a ticket of its own.

## Not part of this

The other logos are in `spike/logo/deprecated`, on the author's disk only; the repo has just the README about them. Where their notes recommend or choose something else, this choice is newer. `spike/logo/deprecated/exploded` is the series Sensui comes from, with the reasons why the others were left out; nothing here needs it.

`examples/what-is-etoki`, with the riddle logo, was never committed.

## Comments

**23 December 2026.** Specified in [the spec](../spec.md), with tickets 02 to 13. The author's answers to the questions above: it goes in the README, the favicon and the start of the showcase, and never in the videos users make; some people may see a fish; the colours are still open; and `examples/what-is-etoki` is no longer in the repo, so the showcase starts anew from the author's original, with the logo as its opening. Part 2 follows neither A nor B as written: the movement comes from the Assembly's own file.
