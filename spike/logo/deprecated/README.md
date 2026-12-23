# Deprecated: the other logos for Etoki

None of these was chosen. [Sensui](../sensui) passed the spike on 23 December 2026; see the [README of the spike](../README.md). Where a note below recommends or chooses a logo, it was written before that.

**Only this file is in the repo.** The folders, pictures and videos it names are 56 MB, and stay on the author's disk.

## Rounds with an exploded view: `exploded/`

The series Sensui comes from: Black Box, Kokekokko, an octopus, a cat, a magic lantern and others, animated in three pages, `etoki-logo-exploded.html`, `-2.html` and `-3.html`. `ideas.md` has the reasons for and against each.

## Riddle, the second round

`riddle/`: a sign that nobody can read from the front. It is the letters E, T, O, K and i one behind the other, locked into one block with a flat front; taken apart and seen from the side it spells the name, and the "i" is the storyteller before the picture. After Xu Bing's Square Word Calligraphy.
Weaknesses: busy at 16 px, faint in Blueprint, and the E, O and K carry small steps where they lock. Look-alikes: text searches only.

## Rounds three and four

- `options/`: placements that make an icon (play button, file, clapperboard, camera...), and `playground.html` to try others.
- `round/`: **Ball**, a play button that is a ball, whose O is its back, a bowl with the triangle; and **Orbit**, a ring with an i in it, the sign for "information". E, T and K stand edge-on behind that i, so the front does not show them. The ⓘ sign itself is in general use.

- `orbit/`: the ring again, without the ⓘ. E, T, O and K are cut out of four tubes, one inside the other, so each is a plain ring from the front and a letter from the side; the i in the middle is what differs: **Bang** (a "!" that turns into an i), **Aha** (the same, leaning), **Planet**, **Play**, **Eye**. The first three turn before they open, which the 3D Plugin cannot do: `orbit/turn.patch` adds a trial `{logo turn 180 1s}`; without it their Scripts do not pass `check`.

## Round five: `spin/`

A round sign of five bars. Each bar is a whole, flat letter seen from its edge; it spins like a top, the bars fly apart and each letter turns to face the viewer. **Bars** has an orange i; **Play** has a play button painted on the front edges of T, O and K, which is gone once they turn. The 3D Plugin cannot turn Parts: `spin/spin.patch` adds a trial `{logo spin 3s}` and `{logo unspin 2.4s}`; without it the Scripts do not pass `check`.

## Round six: `whole/`

The slices of round five look broken when closed. Here the sign is one whole piece, the O of the name, and E, T, K and i wait behind it, edge-on. It opens as in round five. **Dot**: a ring with a ball, which hops out to be the dot of the i. **Bubble**: a speech bubble with a play button. **Play**: a play button. `whole/spin.patch` is the trial change of the 3D Plugin they need (it replaces the one of `spin/`).

## Round seven: `dot/`

The Dot of round six, with other ways to open. The letters are tiny inside the ball and grow as they come out, so the closed sign is only a ring and a ball. **Bounce**: the ball hops along and a letter springs up wherever it lands. **Gyro**: the ring tumbles like a gyroscope and the letters circle it. **Burst**: the ball swells and pops, the letters hang in the air, then snap into place. `dot/open.patch` is the trial change of the 3D Plugin (it replaces the one of `whole/`): `{logo open bounce 4s}`, `{logo close bounce 3s}`.

Looks for it: `letters.png`, `balls.png` and `colours.png`, and three of them in 3D with Bounce (`looks.mp4`): **round** (the ball rests in the ring; `round.svg`), **arc** and **cut**, each with a Style of its own in `styles/`. Our letters are drawn, not a font.

## A fresh pair of eyes: `fresh/`

Three ideas from a subagent that got only a written brief, without our logos: **Yokome** (five letters in a row, each carved to be a round face from the front and a letter from the side; `yokome.html` plays it), **Onigiri Play** and **Daruma Drop** (drawings only). `ideas.md` has the details, `three-ideas.png` shows all three. Not checked against existing logos.

## The combination: `carved/`

The ring and ball of `dot/` with the carving of Yokome: each letter is cut from the side out of a tube, so the word seen from its end is the ring. Closed, the tube is as flat as a coin; it grows, the ball lands on the pieces one by one, and each turns its side to the front (`carved.mp4`, `moments.png`, `styles.png`). The movement needs the trial change of the 3D Plugin in `open.patch`; without it the Script does not pass `etoki check`.

Quicker openings for it (`quick.mp4`, `quick.png`), each with a Script of its own in `carved/scripts/`: **domino** (the ball hits the side of the E and each letter turns the next), **tunnel** (the ball shoots through the tube), **accordion**, **propeller**, **wheel** and **slam**. They take 1.6 to 2.5 s; the first one took 4.6 s.

**Slam** is the one chosen, made again at 3 s (`slam.mp4`, `slam.png`, `slam-styles.png`): the ball jumps out, hangs in the air and hits the ring once, pressing it flat, the letters fly up in a fan, each spinning, and land from left to right, and the ball comes last. Closing takes 2 s and is a movement of its own: the ball flies straight back into the ring. `quick.mp4` and `quick.png` still show its first version.

## The first round

Four ideas, each one object that is flat from the front and comes apart in 3D. See `sheet.png` and `styles.png`.
To watch one: `node dist/etoki.mjs preview spike/logo/deprecated/roofless/scripts/logo.yaml`. Another Style: change `style` in its `etoki.yaml`.

| | Idea | Opened | Front and 2D match* |
| --- | --- | --- | --- |
| **Joint** | An "e" of timber bars that lock together, like a Japanese joinery puzzle. The orange square is the end of a long key. | "Pull the key, and it all comes apart." The key goes first, then the bars, in all three directions. | 98% |
| **Steps** | An "e" that is a spiral staircase seen from above. The crossbar is the landing at the top. | "One Beat at a time, up to the whole picture." | 96% |
| **Roofless** | An "e" that is the plan of a small house, after the scroll painters who left the roofs off. The orange dot is the storyteller's head, in a round window. | "Take the roof off, and somebody is explaining a picture." A storyteller with a pointer, three listeners and a scroll. | 98% |
| **Teller** | Not a letter: the storyteller, a wooden doll holding up a scroll. | "Behind every picture are its Beats, and behind them a Script." | 98% |

\* Shared area of the two outlines, in Plain without the floor's shadow, after lining up their boxes. The rest is mostly thin gaps between Parts. Joint and Steps are built wider with distance, so perspective cancels out. Colours differ more: faces seen from above come out paler than the SVG, and Teller's head is a shaded ball.

## Weaknesses

- **All:** the Style's shadow stays in the front view. A style file with `3d: { floor: { share: 0 } }` removes it from the floor, for the whole project.
- **Joint:** hard and technical; the opened bars look small in the frame. The centred square recalls the corner of a QR code.
- **Steps:** the round "e" is the most common shape of the four, close to a ring chart. Its icon loses the steps. One step keeps a shadow from the next in the front view.
- **Roofless:** only the roofs and the scroll move, so it opens rather than explodes. At 16 px the dot is about one pixel. The nearer roof fades as it lifts.
- **Teller:** the busiest at 16 px, and close to the usual "person at a board" icon. It does not show the "e".
- **Blueprint** draws all four faintly.

## Look-alikes

Text searches only, no image or trademark search; do both before adopting one.

- **Joint:** no brand found; kumiki puzzles do have a key piece that comes out first.
- **Steps:** a US trademark for a green "e" with orange lines (85611069), the /e/ Foundation's round "e", Groupe E, Internet Explorer; logo makers sell "E" staircases.
- **Roofless:** only generic floor-plan and "software E" templates.
- **Teller:** no match among storytelling apps. From memory, Google Classroom's people in front of a board is the nearest.
- No product named Etoki turned up.

## Recommendation

**Roofless.** It is the only one that opens into a scene, that scene is what "etoki" means, and the dot has a reason you discover. Take **Joint** if a real explosion and the strongest shape at 16 px matter more.

Dropped on the way: a sun crossed by mist (too near Eclipse and Elementor) and a plain open scroll (dull).
