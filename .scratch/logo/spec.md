Status: ready-for-agent

# Spec: Sensui, the logo of Etoki, and the opening of its showcase

Etoki gets its logo, Sensui: refined, in the README and the browser tab, and as an Assembly that opens into the name in any Style. The first explainer to use it is a new `examples/what-is-etoki`, which for now is only that opening.

Written on 23 December 2026 from [the idea](issues/01-sensui.md) and the author's answers of that day. The author agreed to all of it the same day, with one change: the opening is for the showcase only.

**Where:** one integration branch, `sensui-logo`, from `master`, with a PR for all of it. Each ticket is built in a branch of its own and merged into that one. Nothing is committed to `master` directly.

## Problem Statement

Etoki has a chosen logo that exists only as an uncommitted spike, with known weak points and no search for look-alikes. It cannot be shown in an explainer: the 3D Plugin can slide Parts, but not turn them or change their size, and the logo needs both to become a word. So the showcase the author wants to make about Etoki has no opening.

## Solution

Refine the drawing, then the movement, with the author picking each. Put the SVG files to use at once. Teach the 3D Plugin to play a movement that the Assembly's own file carries, as real products exported from Blender do, and make Sensui such a file. Then write the opening of the showcase as an ordinary Script.

## User Stories

1. As a visitor of the repo, I want to see the logo at the top of the README, on a light or a dark page.
2. As someone with many tabs open, I want to recognise a Presentation or the preview by its icon.
3. As a viewer of the showcase, I want to see a small submarine open and become the word ETOKi, so that I see what Etoki does before it is explained.
4. As the author, I want the logo in any Style, so that it matches the explainer it is in.
5. As the author, I want to play the opening backwards, so that an explainer can end on the icon.
6. As the maker of a product with hinges, wheels or gears, I want to play the movement in my file on a Cue, instead of only sliding Parts apart.
7. As the Director, I want `etoki check` to tell me which movements a file has and what is wrong with a Cue, so that I can use them without seeing them.

## Decided

By the author, on 23 December 2026:

- **The logo is Sensui.** What it must do, and the author's remarks on its movement, are in [the idea](issues/01-sensui.md) and hold for every ticket.
- **Where it goes:** README, favicon, and the start of the showcase, with its animation. **Never in anyone else's videos:** Etoki adds no logo or intro to what a user renders, not by default and not as a setting. That would annoy users.
- **The fish:** try to make it read less like one, and accept that some people see it anyway.
- **The drawing is First**, the one of the spike, chosen over four new ones of [round 2](../../spike/logo/sensui/round-2) because its K and E can be seen best. Its icon stays as it is, at 16 px too: a drawing made for that size was too different. Only the word is spaced by eye.
- **The name stays Etoki**, knowing what [the search](../../docs/research/logo-look-alikes.md) found. It is registered on npm once the rest is done (ticket 14).
- **The movement is Refined**, of [round 3](../../spike/logo/sensui/round-3): the first one, with the K behind the hull instead of in front of it, and a ball that leaves without a jump.
- **The colours are teal and pink.** Whether they are also the colours of Etoki beyond the logo is open, and nothing here needs it.
- **The showcase starts from the author's original** `what-is-etoki` (in the author's own project, `~/my-video`: the Script is `scripts/what-is-etoki.yaml`), not from the later one with the riddle logo. It becomes a new explainer in `examples/`. Its first part is only the opening: the logo, and how it opens.

## Design

Proposed on 23 December 2026, and agreed by the author.

### One way into the showcase, not two

The idea names two ways: an Assembly, or Footage made from the page. The Assembly is the one to build. It works in all nine Styles, stays sharp, and can be turned in a Presentation. Footage then costs nothing extra: the opening is a Chapter, `etoki render` writes a clip per Chapter, and a project without the 3D Plugin can show that clip as Footage, if its author chooses to.

### A movement comes from the Assembly's file

glTF, the format every Assembly already passes through ([ADR 0007](../../docs/adr/0007-threejs-occt-wasm-replicad.md)), can carry named animations that move, turn and scale. Etoki throws them away today (`plugins/3d/src/prepare/write.ts`). Keep them, and play them on a Cue:

| Cue on the Assembly | What it does |
| --- | --- |
| `{logo play open}` | plays the movement `open` once, at its own length, and stays at its end |
| `{logo play open 2s}` | the same, in 2 seconds |
| `{logo play open back}` | plays it backwards, from its end to its start |

- `play` is already the word for Footage, and its meaning is the same.
- The Script format gains one action and no numbers for angles or sizes. The movement is data in the file, so [ADR 0004](../../docs/adr/0004-plugins-outside-core.md) and the rule that code never lives in Scripts both hold, and nothing in the Plugin is made for one logo.
- **Not chosen:** `turn` and `size` Cues for single Parts (Sensui would need dozens, and still not the way of its ball); named poses in the Model (the way between two poses is what makes the logo); a movement written as code in the page (code from a project would reach every output).
- New glossary term: **Movement**, a named motion of an Assembly's Parts that its file carries, played by a Cue.
- The choice is hard to reverse, so ticket 08 writes an ADR for it.

### Rules for a Movement

- It moves whole Parts. If the shapes of one Part move differently, that is an error which says to make them Parts of their own.
- At its start every Part is where the file puts it. If not, that is an error, for the Assembly would jump.
- Playing one from anywhere but its start (or, with `back`, its end) is an error, and so are `explode` or `assemble` while one is not at its start. One thing moves a Part at a time.
- Skinned meshes and morph targets are not supported; an error says so.
- Only GLB files carry Movements. STEP files and Parts as code have none.
- A Model without Movements, and a Script that plays none, renders the same bytes as before.

### A camera without perspective

The closed logo must look exactly like the icon, so Parts at different depths must not come out at different sizes. A Model may say `perspective: false`; the default stays as it is. Views, orbiting, labels and turning by hand work the same with it.

### The camera while a Movement plays

The camera keeps the whole Movement in the picture, and does not twitch with every spinning Part: it frames what the Assembly takes up at the start and at the end, goes evenly from one to the other, and stands back where the Movement reaches further.

### The logo as an Assembly

- Six Parts: `e`, `t`, `o`, `k`, `i` and `ball`, in one GLB, with the Movement `open`. It is generated from the same outlines as the SVG files and the same `pose(t)` as the page, sampled at 60 a second, so the three cannot drift apart.
- The letters share one tone and the ball has another. In a Style they take the Style's colours; the logo's own colours come from a style file in the example.
- The thin centre lines of the page are left out at first. The author decides on seeing it whether they are missed.
- The page's camera movement becomes `view` Cues beside `play`.

### Where the files live

`logo/` at the root of the repo holds what is final: the SVG files, their source, the GLB and its build. `spike/logo` stays the record of how it came about.

## Testing Decisions

- **Seam A** (no browser): where each Part is, how it is turned and how large, at any time of a `play` Cue, forwards and back; every error above.
- **Seam B** (pinned Chromium): a Part turned by a Movement is drawn turned, in the original look and in a Style, with its shadow and lines; the video is byte-identical twice; a Presentation plays, pauses and goes back.
- **The logo:** `spike/logo/sensui/src/check.mjs` holds for every version the author sees. For the Assembly: seen from the front, closed, it matches the icon's SVG as closely as `check.mjs` asks of the page, and after `play open` and `play open back` the picture is the same as before.
- Tests that pin hashes pass unchanged, except where a favicon is meant to change an HTML file.

## Out of Scope

- A logo, intro or watermark in users' videos, Chapter clips or Snapshots, and in what `etoki init` creates.
- **The rest of the showcase**, after its opening. It gets a spec of its own once the author has seen the opening.
- Movements that loop, overlap, or play from the middle; Movements written in Etoki.
- Using the logo's colours for anything else of Etoki's.
- Registering a trademark. Ticket 03 looks for conflicts and is not legal advice.

## Tickets

| | Ticket | Blocked by |
| --- | --- | --- |
| 02 | [Commit the spike](issues/02-commit-the-spike.md) | none |
| 03 | [Look-alikes](issues/03-look-alikes.md) | 04 |
| 04 | [New drawings and colours](issues/04-new-drawings-and-colours.md) | 02 |
| 05 | [The author picks the drawing](issues/05-author-picks-the-drawing.md) | 03, 04 |
| 06 | [README and favicon](issues/06-readme-and-favicon.md) | 05 |
| 07 | [The movement, refined and picked](issues/07-movement-refined.md) | 05 |
| 08 | [Tracer: play a Movement from the file](issues/08-tracer-play-a-movement.md) | none |
| 09 | [Movements everywhere a Part is used](issues/09-movements-everywhere.md) | 08 |
| 10 | [A camera without perspective](issues/10-camera-without-perspective.md) | none |
| 11 | [Sensui as an Assembly](issues/11-sensui-as-an-assembly.md) | 07, 09, 10 |
| 12 | [The opening of the showcase](issues/12-opening-of-the-showcase.md) | 11 |
| 13 | [The author tries it](issues/13-author-tries-it.md) | 06, 12 |
| 14 | [Register the name on npm](issues/14-register-on-npm.md) | 13 |

Two lines can go on at the same time: the logo (02 to 07) and the 3D Plugin (08 to 10). They meet in 11.
