# Research: styles, icons and infographics

> **Built since.** This report and `spike/styles` are the research; what Etoki has now is described in the [README](../../README.md#styles), [ADR 0009](../adr/0009-styles-applied-by-the-engine.md) and [ADR 0010](../adr/0010-icon-names-are-etokis-own.md).

22 December 2026. For the idea in [illustrated-components](https://github.com/jokla/etoki/blob/f6edbd6/.scratch/illustrated-components/issues/01-explore-icons-in-diagrams.md). Code: [spike/styles](../../spike/styles). Run with `cd spike/styles && npm install && npm start`, or `npm start -- film papercut` for a video (needs FFmpeg). The nine styles in 2D and 3D: `npm run demo -- film` and `npm run demo -- html`.

**Question:** how can an author pick a look, as in Gemini Notebook's infographics, and keep it (style, icons, animation) the same across many explainers?

**Answer:** make the look data that the engine applies, not something the AI draws again each time.

1. **Styles in the core.** Nine, from Plain to Blueprint, chosen with one line in `etoki.yaml`. A project can adjust one or write its own.
2. **Icons in the core, by name.** One shipped set (Tabler, MIT), plus the project's own `icons/` folder. The style decides how they are drawn.
3. **A self-laying-out `infographic` Component** for steps, cards, figures and comparisons, next to `graph`.
4. **The AI still creates, but once.** It draws a missing icon or a custom style into a project file, and every later explainer reuses that file.

5. **The style also draws the 3D products**, so an Assembly and the diagram next to it look like one hand made them. A project, or a single Model, can keep the CAD file's own look instead.

An outside infographic library would not help. A small icon library does.

![The nine styles: a diagram, a 3D product in the style, and the same product with its original look](images/styles-2d-and-3d.jpg)

Eight of them on a denser Beat:

![Eight styles on one Beat](images/styles-all.jpg)

## How others do it

| | How a look is chosen | How it stays the same across pieces | What Etoki can take from it |
| --- | --- | --- | --- |
| **Gemini Notebook** (was NotebookLM) | Ten presets, or auto-select, plus a free prompt | No way to save a style is documented; you copy the prompt. The download is a PNG. Google warns of "visual or factual inaccuracies" | The menu of named looks |
| **HyperFrames** (HeyGen, Apache-2.0) | 13 `FRAME.md` presets: exact values on top, prose below | All videos share one `frame.md`, but when it changes the agent has to rebuild each video | Values plus a short "when to use, what to avoid" |
| **Remotion** | No style system in its official skills; Elements are components you copy in | Up to your own code | Copying shared parts into the project, where you own them |
| **DESIGN.md** (Google Labs, Apache-2.0, alpha) | One file of values and prose | A linter checks references and contrast | A checked file; possible import later |
| **AntV Infographic** (MIT) | Templates with `light`, `dark` and `hand-drawn` themes | Theme settings per graphic | Choose a *structure* first, let the engine lay it out |
| **D2** | Theme number and a `--sketch` switch | Same flags | Sketching as a switch on any diagram |

Gemini's ten are Sketch Note, Kawaii, Professional, Scientific, Anime, Clay, Editorial, Instructional, Bento Grid and Bricks. Its strength is illustration, because an image model paints each one. That is also why it cannot promise the same camera icon twice, animate a part on a word, or update a number without redrawing.

**AntV Infographic was run, not only read.** It makes good pictures, but does not fit:

- its text is HTML inside the SVG (`foreignObject`, 8 in a three-item graphic), which [ADR 0002](../adr/0002-in-browser-svg-rendering.md) avoids, and which could not be exported to Excalidraw;
- icons given as words are looked up on a remote server, so words from the author's subject leave the machine, and "camera" came back as a camera with an arrow, "eye" as an eye with a magnifier;
- it draws stills, with no parts for Cues to target.

## Why the first ten styles looked average

The first version of this spike had ten styles, and the verdict was "kind of average". Measured, that was right: all ten were one drawing (small boxes, small icons, thin arrows) in ten sets of colours and fonts. The drawing covered about half of the Stage, and 3 to 17% of it was filled. Nothing was big, so nothing led the eye.

What research says about pictures like these, and what was done with it:

| Finding | What the new styles do |
| --- | --- |
| In half a second, appeal follows mostly from colourfulness, then from complexity ([Harrison et al. 2015](https://wildlab.cs.washington.edu/Publications_files/Harrison_CHI2015.pdf), 1,278 people) | Five strong tones each, on large areas; one idea per Beat |
| Titles that state the message are what people remember; fitting pictograms do no harm and can help ([Borkin et al. 2015](https://vcg.seas.harvard.edu/files/pfister/files/infovis_submission251-camera.pdf)) | Large titles at the left, one large icon per item |
| Pictures that *stand for* the data help; pictures behind it distract ([Haroz et al. 2015](https://www.tableau.com/research/publications/isotype-visualization-working-memory-performance-and-engagement-pictographs)) | All decoration is on the things themselves; backgrounds stay quiet |
| Movement helps when it is staged and means something ([Heer and Robertson 2007](https://idl.uw.edu/papers/animated-transitions)) | Things arrive only on their Cue, line first, and then stand still |
| Planning on a curved metro map was faster than on an angular one ([Roberts](https://repository.essex.ac.uk/26174/1/Roberts_et_al_IDJ_2016.pdf)) | Generous curves for connections |

These studies are about charts, infographics and maps, not narrated explainers, so they are a good guide and no proof.

## Materials, not themes

A style now has two parts:

- a **material**, in code: what a thing stands on, how light falls on it, how a line runs, how it arrives;
- a **look**, in data: which material, colours, fonts. One line each in [looks.ts](../../spike/styles/looks.ts).

A material draws from any outline icon and any colour, so nothing is illustrated by hand and a project's own icon works everywhere.

| Style | Material | How things arrive | Good for |
| --- | --- | --- | --- |
| **Plain** | A pale tile, a thin line, room around it | Fades in, calmly | Anything where the content should speak alone |
| **Sketch** | Pencil and crayon on paper, drawn by a simulated hand | The hand draws the line, then colours it in | Thinking aloud, teaching, first drafts |
| **Diorama** | Every icon becomes a solid object on a block, in one light | The block rises, the object drops on it | Systems, products |
| **Overprint** | Three printed inks, their overlaps and halftone dots, slightly out of register | One ink after another | Ideas, stories |
| **Aurora** | Glass in front of coloured light | Glides up out of the glow | Software, launches |
| **Papercut** | Sheets of paper with windows cut into each other | Cut open layer by layer | Introductions, people |
| **Transit** | A metro map: each way through the graph is one coloured line | The line runs to the next stop | Flows with several ways through |
| **Watercolour** | Layered washes and an uneven pen | The paint spreads, then the pen draws | Teaching, early ideas |
| **Blueprint** | A working drawing with its construction lines | Drawn line by line | Engineering |

![How five of them arrive](images/styles-entrances.jpg)

### The maths

All in [maths.ts](../../spike/styles/maths.ts), about 220 lines, no library.

- **Light and shade.** From one colour, in a colour space where equal steps look equal (OKLCH). Light turns towards yellow and shade towards blue, as painters do, so shadows look like shadows.
- **Tones for every eye.** `spread()` moves five colours apart, each as little as possible, until they can also be told apart with either common form of colour blindness. Several styles failed this at first, Plain and Sketch among them; all nine pass now.
- **Layout that fills the Stage.** Dagre gives only the order. The size is the largest at which everything fits, with real letter widths, and spare room goes into the gaps. A node that everything passes through is drawn larger.
- **Fewest lines.** Transit covers all connections with as few ways through as it can find, and names each by the one stop only it calls at.
- **Springs, solved.** Any moment can be calculated by itself, which frame-by-frame rendering needs.
- **Chance that repeats.** A paint blot depends on the icon and tone only, so a camera has the same blot in every explainer.

## Sketch: how to look drawn by hand

![Sketch, in 2D and 3D](images/styles-sketch.jpg)

The usual trick, a random wobble along each line (Rough.js, Excalidraw), looks like a machine shaking. A hand does something else: it plans a smooth movement, starts slowly, speeds up, and slows down.

| Source | What it says | What Sketch does |
| --- | --- | --- |
| [Meraj et al. 2008](https://rmarcus.info/blog/assets/humanLines/Meraj08.pdf), after Flash and Hogan 1985 | A hand's path follows the smoothest movement (least jerk). Few control points on it, each a little off to the side, give a pencil line | The same formula and number of points, for every line |
| [Their 2009 study](https://tobias.isenberg.cc/personal/papers/Meraj_2009_AMU.pdf) | 11 people judged 18 pictures, 3 seconds each, and were wrong 42% of the time, mostly by taking generated lines for real ones | Evidence that such lines *often* pass for hand-drawn. It tested the paper's lines, not this style |
| [Wood et al. 2012](https://openaccess.city.ac.uk/id/eprint/1274/) | Sketchy graphics invite people to engage and comment, but judging areas gets harder the sketchier they are | Data shapes should stay exact; only their outline and filling are sketched |
| [Praun et al. 2001](https://gfx.cs.princeton.edu/proj/hatching/hatching.pdf) | On moving 3D, strokes must stick to the object and keep their density | Hatching is fastened to each Part, so it does not swim |
| [Caveat](https://fontsource.org/fonts/caveat/about) (Open Font License) | A letter changes with the letters around it | Used for headings; Kalam for small text |

Added on top: a line gets thinner where the hand is fast, overshoots a little at corners, is drawn on screen at the speed of the hand, and colour is scribbled in back and forth. The paper's scanned pencil texture is replaced by a small paper grain, which is cheaper. [perfect-freehand](https://github.com/steveruizok/perfect-freehand) and [Rough.js](https://roughjs.com/) were considered and are not needed.

## The style also draws the 3D product

**Yes, a style can drive the 3D look**, and it matters: a grey CAD render next to a watercolour breaks the spell. One shader draws the product in all nine styles. A style only sets five to ten values, for example for Transit two flat steps of colour and a thick outline, for Sketch hatching and a line drawn twice, for Blueprint hidden edges.

- **Same light, same colours.** The light comes from the upper left as in 2D, and shades are made with the same maths.
- **Same tone for the same thing.** The lens is blue in the diagram and blue on the product. Parts nobody is talking about stay neutral, so the colour points at what matters.
- **Still a product you can turn by hand** in the Presentation, in every style.
- **Edges you can read, floors that stay quiet.** Diorama has dark edges and Papercut white ones, so the faces come apart. Sketch has no shadow on the floor and Overprint a plain light grey one: hatched or dotted shadows drew the eye away from the product.
- **Frames repeat exactly**: one 3D frame per style, drawn in two separate browsers in a different order, came out identical.

### Keeping the original look

Sometimes the product's own colours are the point. One setting keeps them for every product in the project's videos, and a Model can differ from the rest, in either direction:

```yaml
# etoki.yaml: every product
theme:
  style: papercut
  products: original        # or styled, the default
```

```yaml
# models/camera.yaml: only this one
type: 3d/assembly
file: ../cad/camera.step
look: styled                # or original
```

`original` is today's 3D, unchanged: on white it differs from it by at most 2 of 255 levels in any pixel. Diagrams, text and backdrop stay in the style. Colours put on a Part by a Cue, such as a highlight, still follow the style. A misspelled value or Model name is an error that says what is allowed.

In the spike the two settings stand together in [demo/styles.yaml](../../spike/styles/demo/styles.yaml), because `src/` and `plugins/3d` are not touched. In the product, `plugins/3d` also has to draw on a transparent background, so that Aurora's or Papercut's backdrop shows behind the product: three small changes, tried here.

What a 1080p video frame costs, drawing and capture together, on the development computer:

| | Today's 3D | Styled 3D |
| --- | --- | --- |
| Graphics card (RTX 5080) | 15–30 ms | 16–54 ms; the same for the two styles compared side by side |
| Software only | about 190 ms | 315–420 ms, about 1.8 times as long |

The two-minute video with all nine styles took 30 s on the graphics card. In the Presentation, Blueprint ran at about 51 frames a second while a video was rendering on the same machine.

To build it: about 270 lines next to `plugins/3d`, the look passed to painters, and `tone` on a Part in the Model. Limits so far:

- glass is drawn opaque;
- tested with one small camera module only.

## What the spike showed

Nothing in `src/` was changed.

- **It works on existing Scripts.** The frame-scheduling example, its Plugin included, takes all nine without an edit. The spike guesses its icons from the node ids; in the product they would be written in the Model.
- **A brand is six lines.** The style below extends Overprint with three inks, an ink, a paper and an accent colour.
- **The same thing is the same picture** in every explainer: checked for three icons in every style, one of them the project's own.
- **Frames repeat exactly**, checked on one Beat per style.
- **It is fast enough:** 0.7 to 8 ms to make a 2D frame and 3 to 14 ms to paint it on the development computer, where 60 frames a second allow 16.7 ms. Papercut and Sketch have the least room to spare: together the two steps can pass 16.7 ms while something is moving.
- **It is stronger on paper too.** For the first eight, on the same Beat, colourfulness went from 10–49 to 33–52, and the area the drawing spans from 48–70% to 79–90% of the Stage. (Aurora is left out of the second figure, because its background counts as drawing.)

![A brand in six lines](images/styles-brand.jpg)

![Two explainers, one series: Papercut above, Diorama below](images/styles-series.jpg)

![The existing example, unchanged](images/styles-existing-example.jpg)

### Icons

Looked up 70 things that technical explainers name ("server", "queue", "ticket", "sensor"):

| | Licence | Icons | Found by name | Found by tag | Missing |
| --- | --- | --- | --- | --- | --- |
| **Tabler** | MIT | 5654 | 61 | 8 | 1 |
| Lucide | ISC | 2204 | 55 | 14 | 1 |
| Phosphor | MIT | 1512 | 48 | 12 | 10 |

"AI model" is missing in all three. A match only means that an icon with that word exists, not that it is the right picture.

- **One set is enough.** Phosphor was first used for two-tone icons, but its router looks nothing like Tabler's, so changing style changed the picture. Filling the closed shapes of the outline icon gives two tones from one drawing.
- Filled icons are patchy: 4 of the 22 shipped icons used had none, so no style uses them.
- **A project's own icon behaves like a shipped one.** `gimbal.svg`, drawn by AI for this test, works in every style (the "Pipeline" card in the first picture). It is held to simple rules: 24 grid, line width 2, paths only, no colours. A broken rule is an error the Director can fix.
- Emoji sets do not fit: Fluent's fixed colours ignore the style, and OpenMoji is CC BY-SA.

### Where it falls short

- **It is not Gemini's illustration.** There are no painted scenes or characters.
- **Icons without closed shapes are weak in Diorama.** The router is the hardest to read.
- **Captions can leave one word alone on the last line** ("idle."). They are drawn by the engine, not the style, and should be balanced there.
- **Older Components get the material but not the drama.** The timeline looks tidy, not striking; it could use the tones.
- **Excalidraw is untested with the new materials.** The proposal is to export the plain drawing with its icons as lines, which worked in the first version of the spike. Paint and paper do not carry over.
- Not tested: Footage inside a style, a large product with hundreds of Parts, 3D on a real phone or a weak graphics card, and whether a fresh Director uses all this well. Whether people find it striking is a matter for people, not for these numbers.

## Proposal

### What the author writes

```yaml
# etoki.yaml: the same for every explainer in the project
theme:
  style: papercut           # a built-in one, or a file: styles/brand.yaml
  accent: "#0b5cad"         # anything set here wins, as today
```

```yaml
# styles/brand.yaml: only what differs
extends: overprint
inks: ["#ff7a45", "#2f9fc4", "#f7c948"]
ink: "#3b1f4a"
paper: "#fff7ec"
accent: "#ff7a45"
```

```yaml
# a Script or Model says what things are, never how they look
- { id: detector, label: Detector, icon: target, tone: 2 }
```

The style belongs to the project, not to a Script: that is what keeps a series together. Without `style`, everything looks as it does today. `etoki check` warns when a brand's colours are too close for some eyes and suggests the nearest ones that work.

Three levels of freedom, each optional: pick a style, change its colours and fonts in a few lines, or write a new material in a Plugin (six small functions; the shipped ones are 10 to 40 lines each).

### For a large project

- `etoki.yaml`, `styles/` and `icons/` are the visual identity, in version control. Changing one line and rendering again updates every explainer.
- **The Model holds `icon` and `tone`**, so the detector has the same picture and colour in every Script that uses the Model.
- Several projects share an identity through a Plugin that brings styles and icons. Plugins can already be private.
- `etoki icons <word>` searches the names, and `etoki styles` draws the author's own Script in all of them to choose from.

### Core or Plugin

| Core | Why |
| --- | --- |
| Materials, looks and the pass that applies them | Has to reach every Component, Plugins' included; a Plugin cannot do that |
| A curved `path`, gradients and blending in the display list | The materials need them; the spike writes them around the display list, which the product should not |
| `icon` and `tone` on `graph` nodes, and its new layout | The Script says what things are, the style how they look |
| `infographic` with `steps`, `cards`, `figures`, `compare` | Lays itself out, so the Director places nothing |

| Plugin | Why |
| --- | --- |
| The 3D drawing itself, in `plugins/3d` | The core only hands the look to a painter; Three.js stays out of the core |
| Company styles, icons and new materials | Private, shared between projects |
| Illustrated scenes, if ever | Placed by hand, which the Director does least reliably |

New dependency: Tabler's outlines only (2.4 MB of data, of which only the icons used travel in the output). No drawing library. Fonts are all under the Open Font License.

### Order of work

1. `path` in the display list and `icon`/`tone` in `graph`, plus the project's `icons/`. Answers the original idea by itself.
2. The format, the maths and three styles that differ most: Papercut, Transit, Diorama. With the colour check as a test.
3. `infographic`, and balanced captions.
4. 3D: move the styled painter into `plugins/3d`, with the look passed to painters, and the `products` and `look` settings.
5. The other six, `etoki styles`, and materials from Plugins.
6. Teach the Director: ask for a style once per project, search icons before drawing one, save what it draws.

Decisions to record as ADRs when this starts: styles are applied by the engine and never by Components, and icon names are Etoki's own short list mapped to Tabler, with the full set reachable as `tabler:name`. The glossary would gain **Style**, **Material**, **Tone** and **Icon**.

## Sources

- Gemini Notebook: [Google Workspace Updates](https://workspaceupdates.googleblog.com/search?q=notebooklm+infographic) (the ten presets, 20 March 2026), [infographic help](https://support.google.com/notebooklm/answer/16758265), [video help](https://support.google.com/gemininotebook/answer/16454555)
- HyperFrames: [repository](https://github.com/heygen-com/hyperframes), `docs/prompting/design-systems.mdx` and `skills/hyperframes/assets/frame-presets`, read on 22 December 2026
- Remotion: [skills](https://github.com/remotion-dev/skills)
- [DESIGN.md](https://github.com/google-labs-code/design.md), [AntV Infographic](https://github.com/antvis/Infographic) 0.2.20, [D2 sketch](https://d2lang.com/tour/sketch/)
- Design research: linked in the table above. Colour blindness follows Machado, Oliveira and Fernandes (2009); watercolour follows Tyler Hobbs's method of layered, deformed shapes
- Sketch and 3D: linked in their sections; also read: [Kalnins et al. 2002](https://gfx.cs.princeton.edu/pubs/Kalnins_2002_WND/wnpr-final.pdf), [Lu et al. 2012](https://gfx.cs.princeton.edu/pubs/Lu_2012_HES/Lu_2012_HES.pdf), and a [pencil effect for Three.js](https://tympanus.net/codrops/2022/11/29/sketchy-pencil-effect-with-three-js-post-processing/)
- [Tabler Icons](https://github.com/tabler/tabler-icons), [Lucide](https://lucide.dev), [Phosphor](https://phosphoricons.com)

Napkin AI is said to save brand styles on paid plans, but only third-party reviews were found, so it is left out of the table.
