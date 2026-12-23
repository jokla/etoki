# 3D

Shows a physical product, an **Assembly**, in 3D.

## Model `3d/assembly`

```yaml
type: 3d/assembly
file: ../assets/device.glb      # or .step/.stp, or .ts (Parts as code); relative to the Model file, any units
parts:
  drive:                        # the Part's id, which Cues name: {drive highlight}
    from: ["Motor", "Gear*"]    # names in the file
    label: Drive unit           # its name on screen; the id by default
    material: brushed-aluminium # what it is made of; as in the file by default
    tone: 2                     # its colour in a Style, 1 to 5
  screws: { from: ["Frame/Screw*"] }
  packaging: { from: ["Crate*"], keep: none }
views:                          # places for the camera: {device view front}
  front: { from: [0, 0.2, 1] }
  motor: { from: [1, 0.3, 0.5], look: drive }
```

- **`perspective: false`** takes the camera's perspective away: Parts at different depths come out at the same size, as in a technical drawing. Leave it out, unless sizes must be compared by eye, or the product seen from the front must look exactly like a flat drawing of it, such as a logo or an icon. A product looks flatter and less real without perspective, above all from a corner; give it views straight from the front, side or top (`from: [0, 0, 1]`). Views, `orbit`, labels and turning by hand work as with it. Nothing dissolves for being near the camera, so Parts in front of a viewed one fade only where they hide it.
- **Parts** are what Cues can address. Name the ones the narration talks about; you need not list the rest.
- **`from`** names shapes or groups at any depth of the file, exactly as written there, capitals included. `*` matches any text within a name. `Frame/Motor` is the `Motor` directly inside `Frame`. A pattern that begins with `/` only matches at the top of the file: where every servo holds a `Screw:1`, `/Screw*` takes only the screws that stand alone. Everything under a name goes with it.
- Shapes that no Part claims become Parts by themselves, one per outermost name in the file. Their ids are those names in lowercase with dashes: `Body_0437` is `body-0437`. `etoki check` lists all ids when a Cue names one that does not exist.
- A shape can be in one Part only, and every pattern must match something. The errors name the shapes and the closest name.
- **`material`** gives a whole Part one material in place of all the file gave it. CAD files rarely carry any, so set it for every Part the viewer looks at. A Part without one keeps the file's colours.
- **`keep: none`** leaves a Part out of every output, its name included. At the top level of the Model it goes for everything that does not say `keep: all`, so only the Parts you list with that are shown.
- **`keep: shell`** keeps only the Part's **Shell**: what can be seen from outside that Part on its own, with every other Part taken away. Its insides are removed while preparing, so they are in no output: the HTML is smaller and drawing is faster. See **Shells** below.
- **`views`** name sides to look from. `from` is a direction, as seen from the product: x to the right, y up, z to the front. Only the direction counts; Etoki works out the distance. `look` is the Part to show, a list of Parts to show together (`look: [lid, board, motor]`, to come closer to the pieces of an opened product than the whole scene would), or the whole Assembly without it.

### From a raw CAD file to a good Model

Start with a Model that holds only the file, then look at the Parts before writing any:

```yaml
type: 3d/assembly
file: ../assets/device.step
```

`etoki parts models/device.yaml` writes a **Part sheet** into `out/parts/device/` and prints its list. Open `part-sheet.png` (and `part-sheet-2.png` and on, when there are more than ten entries) as an image, and read the list beside it. It takes a few seconds, less the second time.

- Page 1 shows the whole product from the front, right and above, with a number on each entry. Below it every entry has a tile of its own, enlarged and alone, under the same number as in the list, with its name, size and triangles. Small things are readable in their tile; a small picture beside it shows where it sits. Entries that cannot be seen from the front are listed under the picture: find them by their tile.
- The list has one line per entry: its number, name, whether it is a Part the Model already names or an unclaimed shape, its size in the file's units (millimetres for STEP files and code, metres for a GLB; width, height, depth after `up`) and its triangles. Below it are the shapes inside the entries, written as `from` names them.
- An unclaimed entry is an outermost name of the file. When the file has few of those it is split one level further, one level at a time, so that something can be told apart. If everything is in one entry, the names inside are in the shapes list.
- Below that are the file's **Movements**, if it has any, each with its length in seconds, or with what is wrong with it: see [Movements](#movements).
- A Part with `keep: none` is on the sheet too, marked "left out", so you can see what you removed.

From the sheet:

1. Name the Parts the story talks about, from what the pictures show and the sizes say (a long thin one is a shaft, flat and wide a board). Write each as `from: [...]` with the names the list gives, using `*` for numbered families (`screw-*`). Run `etoki parts` again: the numbers of claimed Parts come first, and what is still unclaimed follows.
2. Group small hardware (screws, nuts, washers) into one Part unless the story is about them; they come apart together and share one label.
3. Choose `keep: none` for what the viewer should never see (packaging, test jigs, hidden fixtures). Check the triangles: a few entries often hold most of them, and those are the ones worth a lower `detail`, or a `keep` decision.
4. Fix the way up (`up`) if a tile shows the product on its side: tiles stand it as the Model says.
5. Give a material to every Part the viewer looks at, then look at the settled frame of each Beat (`etoki snapshot <script> --every-beat`).

### STEP files

`file: ../assets/device.step` takes CAD as it is, with its names, nesting and colours. It needs `occt-wasm`, a large optional install used only while preparing; the error says how to get it.

- **`detail`**: `low`, `medium` (default) or `high`: how closely triangles follow curved surfaces, relative to the size of the Assembly. Choose `low` when the HTML file gets too big, `high` when round edges look cut in a close-up. It is for STEP files only.
- **`up`**: the axis that points up in the file, `y` or `z`. CAD usually has `z` up, so that is the default for STEP; for GLB it is `y`. If the product lies on its back, set the other one.
- A product placed several times has a name per place where the CAD tool gave one (`nut_1`, `nut_2`), and else its product's name (`nut`). Name one by its path: `Frame/nut_1`.
- Parts that are the same thing in another place, such as four wheels, are stored once, from GLB files too. Within one Part, repeated shapes are stored each time. So if a heavy piece comes several times, make each its own Part to save space, unless they should move together.

### Parts written as code

`file: ../assets/device.ts` builds the Parts in TypeScript with replicad instead of reading a CAD file. It is for simple products and for ideas that have no CAD, and it comes out as a STEP file in memory, so everything above (`detail`, `up`, nesting, colours, repeats) applies. **The file is code that runs on the author's machine, with the author's rights, every time it is prepared. Write it yourself or read it first; never prepare a file you do not trust.** It needs `replicad` and `replicad-opencascadejs`, and `occt-wasm`, large optional installs used only while preparing (the error gives the command). None of them, nor the code, reaches any output.

```ts
import { makeBox } from 'replicad';
import { defineParts } from 'etoki-3d';

export default defineParts(() => [
  { name: 'base', colour: '#c0392b', shape: makeBox([0, 0, 0], [20, 10, 10]) },
  { name: 'tower/post', colour: '#2e86c1', shape: makeBox([20, 0, 0], [30, 10, 40]) },
]);
```

- The file imports `replicad` (already started: do not start its kernel), `etoki-3d` (only `defineParts` and the type `CodePart`; `plugins/3d/code.d.ts` has the types), Node's own modules, and its own files and packages. Add `code.d.ts` to the `include` of your tsconfig.json for types.
- The default export returns, or returns a promise of, a list of Parts `{ name, shape, colour? }`. Millimetres, z up (`up: y` if you built it standing the other way). A "/" in a name nests it, as in a STEP file: `board/chip-1`, claimed by `from: ["board/chip-1"]` or by `board`.
- Every file the code imports is watched: editing any of them prepares again, and editing the Script does not.
- A mistake names your own file, line and column, for a syntax error and for an error thrown while running, in the file that has it.

### How it comes apart

`{device explode}` needs nothing in the Model. Along the Assembly's longest side, the Part in the middle stays and all others line up on both sides of it, in the order they are stacked and none overlapping. The outermost leave first and return last. Where that is not what the story needs, correct single Parts with `explode`:

```yaml
parts:
  drive: { from: ["Motor"], explode: { axis: -z, distance: 0.8, order: 2 } }
  frame: { from: ["Frame"], explode: false }
```

- **`axis`**: `x` is to the right, `y` up, `z` to the front. `y` alone goes whichever way is nearer; `+y` and `-y` go one way. The Part clears all others by itself, so `distance` is rarely needed.
- **`distance`**: how far it goes; 1 is the longest side of the Assembly. Etoki does not check that it is far enough.
- **`order`**: its turn, 1 first. Parts with the same number move together.
- **`false`** keeps it in place. Others go around it.
- What you leave out stays automatic, and other Parts keep their places. Only `false` can move them, if they would end up in that Part.
- A flat product, such as a stack of layers, opens along its longest side too, which is rarely right. Give every Part the `axis` across the layers.
- Parts side by side, such as four feet, come out one after the other. Group them into one Part to keep them together.

### Movements

A GLB can carry named animations: a hinge that opens, a wheel or a gear that turns, a piece that grows. Etoki calls each a **Movement** and plays it on a Cue. `etoki parts` lists them with their lengths.

| Cue on the Assembly | What it does |
| --- | --- |
| `{device play open}` | plays the Movement `open` once, at the length it has in the file, and stays at its end |
| `{device play open 2s}` | the same, in 2 seconds |
| `{device play open back}` | plays it backwards, from its end to its start |

- Leave the Beat time for it: give it a `hold` as long as what is left of the Movement after the words.
- **Use it for how the product itself moves.** To take a product apart, use `explode`, which needs nothing in the file.
- The camera keeps all of it in the picture: it goes evenly from what the start takes up to what the end does, and stands further back in between where the Movement reaches further. It does not shake with a Part that spins. If a Part goes far out within a fraction of a second, it may be out of the picture for a moment, until the camera has caught up; let it take longer if it matters. `view` and `orbit` may come at any time beside it, and it may begin while they are under way. When the camera has gone up to one Part (`{lid view}`), only that Part is sure to stay in the picture.
- Labels, Footage on a Part, Shells and the fading in front of a viewed Part go by where the Movement has put the Parts. Which Parts fade is worked out for its end, so a Part that only passes in front of the viewed one does not fade. The label of a Part that others keep passing in front of changes its place each time; label it before or after.
- The name in the Cue is the animation's, in lowercase with dashes: "Open Lid" is `open-lid`.

What a Movement cannot do:

- It moves whole Parts. If the shapes of one Part move differently, make them Parts of their own; the error names them. Bones (skinned meshes) and morph targets are not supported.
- It starts where the file puts the Parts; save the file with the animation at its first frame. A Part cannot start at size 0, so let it start very small.
- One thing moves the Parts at a time: `play` one Movement `back` before another, and before `explode` or `assemble`; and `assemble` before you `play`. `etoki check` says so.
- It cannot loop, play from the middle, or play for one Part only. For a wheel that keeps turning, make the animation in the file as long as needed.
- Movements are not written in Etoki: make them where the file is made, e.g. in Blender, and export a GLB with its animations. STEP files and Parts as code have none.

### Shells

```yaml
keep: shell                       # for every Part that does not say otherwise
parts:
  lid: { from: ["Lid"] }          # a Shell too, of its own
  drive: { from: ["Motor", "Gear*"], keep: all }
```

- With `keep: shell` at the top of the Model, all shapes that no Part claims become **one** Part, `rest`, whose Shell is taken as a whole. A product's insides vanish without being listed; name only the Parts the Script talks about. Give those that open, or are seen into, `keep: all`. Pieces repeated inside `rest` are stored each time, so name a heavy piece that comes several times as Parts of their own (each one a Shell): alike Parts share one Shell.
- `rest` is one Part for Cues too: a `view` of a Part inside it fades all of `rest` (the whole frame around a servo and every screw, not only what stands in front of it). Name the Parts that stand around what you go up to; alike ones (six servos) then share one Shell, and the file gets smaller too.
- What a neighbour covers is kept, because the neighbour may move. What can be seen through a see-through material (`glass`, `lens`, or a file material that blends or lets light through) is kept.
- A Part you name is kept, even inside a Shell. If no Beat shows it, `etoki check` suggests `keep: none`.
- A Shell stays put when the Assembly opens, and the others go around it. With an `explode` of its own it moves, as one piece.
- These are check errors, each saying to give the Shell `keep: all`: `explode` or `xray` on it, a Cue aimed at a Part it hides while it hides it (hide the Shell or take the Part out first), and a `view` that puts the camera inside it.
- Every command says how many triangles each Part kept, and by how much the Assembly got lighter. `etoki check` suggests `keep: shell` for heavy Parts that the Script never opens or sees into.
- What can be seen is found by drawing the Part from directions all around it in Etoki's pinned software browser, and checked from other directions. If more than 0.1% of the Part's pixels differ from the whole Part, a warning names the Part: look at it closely, or give it `keep: all`.
- Two runs give the same file. Working out a Shell takes about a second for a product of 20,000 triangles.
- **A Shell is not a protection scheme.** It saves space and leaves out insides nobody can see. But everything that can be seen from outside stays, including what shows through an opening, a gap or a window, and anyone with the HTML file can take the geometry that is in it. Whether the result may be shared is for the author to decide.

### Materials

| Material | For |
| --- | --- |
| `white-plastic`, `black-plastic` | housings, buttons |
| `brushed-aluminium` | panels, rings, dials; the lines run along the Part, or around a round one |
| `steel`, `brass`, `copper` | shafts and screws, fittings and contacts, wires |
| `rubber` | grips, feet, seals, tyres |
| `circuit-board` | a flat board: tracks and pads on its two large faces. Make chips Parts of their own, e.g. in `black-plastic` |
| `glass` | windows and covers: see-through, but bends nothing |
| `lens` | lenses: bends what is behind it. In software a frame can take more than twice as long, so use it only where that shows |
| `screen` | a display that is on; its large faces glow blue |
| `image-sensor` | the chip of a camera: bare silicon that shimmers in rainbow colours, which wander as the camera moves. The chip only; make its frame and contacts Parts of their own |
| `glow` | lamps, light beams, signals: gives off its own light and casts no shadow. Amber; `{beam colour red}` changes it |

### Styles

When the project has a Style (`theme.style` in `etoki.yaml`), an Assembly is drawn in it, like everything else.

- Without a `tone`, every Part gets one in turn. Give a `tone` to the Parts the story is about and the others become quiet neutrals, which is nearly always better for a product with more than five Parts. Use the tone that the same thing has in the diagrams.
- `material` still counts: a dark material stays darker than a light one, and what is see-through stays so. Textures, reflections and `light` setups belong to the original look and are not drawn in a Style.
- **To keep the look of the CAD file**, write `products: original` under `theme` in `etoki.yaml` for all products, or `look: original` at the top of one Model. `look: styled` in a Model does the reverse. Both kinds may be on screen together. Prefer the original look when the narration is about materials or how the product really looks.
- A style file of the project may change how products are drawn, in a block `3d:`. Say only what differs:

```yaml
# styles/brand.yaml
extends: diorama
3d:
  line: [5, 3]                    # width of lines around Parts, and along their edges
  floor: { share: 0 }             # no shadow on the floor; 0.3 is a clear one
```

| Field | What it does |
| --- | --- |
| `line: [outline, edges]`, `ink`, `lineTone` | lines: how wide, their colour, and how much of the Part's tone is in them (0 to 1) |
| `light: [right, up, front]`, `contrast`, `range: [lighter, darker]` | where the light comes from, and how far light and shade are apart |
| `steps` | levels of light, as with cut paper; 0 for a smooth one |
| `floor: { share, colour, soft, hard, plain }` | the shadow on the floor: how dark, its colour, how blurred |
| `fill`, `material` | how much of a Part its tone fills; how much of its own lightness is left |
| `hatch`, `dots`, `wash`, `glass`, `grain` | pencil, printed dots, watercolour, glowing glass, grain (0 to 1) |
| `wobble`, `twice`, `offset`, `drop`, `hidden` | an unsteady hand, lines drawn twice, colour printed out of place, shadows between sheets, dashed hidden edges |
| `arrive` | seconds it takes to be drawn when it appears |

Widths are in pixels of a frame 1080 high.

## Component `3d/assembly`

Shows the whole Assembly from the front, slightly above and to the right, as large as its area allows, until a Cue moves the camera. It needs a `model` and takes no `params`.

| Cue on a Part | What it does |
| --- | --- |
| `{drive appear}`, `{drive hide}` | fades it in or out |
| `{drive highlight}` | makes it shine in the theme's accent colour |
| `{drive dim}` | keeps it clear and fades all other Parts |
| `{drive colour red}` | paints it; `{drive colour own}` gives its own colours back |
| `{drive explode}`, `{drive assemble}` | moves it to where it is in the open Assembly, and back |
| `{drive xray}` | makes it see-through, with what is inside and behind it; `{drive xray off}` closes it |
| `{drive view}` | goes up to it, on the side the camera is on, and fades the Parts in front of it |
| `{drive label}` | shows its `label` beside the product, with a line to it; `{drive label off}` hides it |

| Cue on the Assembly | What it does |
| --- | --- |
| `{device view front}` | goes to a view of the Model; `{device view}` goes back to where the camera began |
| `{device play open}` | plays the Movement `open` of the file; see [Movements](#movements) |
| `{device orbit}` | goes a quarter of the way round what is in view, to the right; `{device orbit left half}` as far as it says (`quarter`, `half` or `full`) and to the left |
| `{device label}` | shows the label of every Part; `{device label off}` hides them all |

- While the Assembly opens, the camera backs off to keep all of it in the picture; a Part in view is followed.
- `{device explode}` and `{device assemble}` open and close the whole Assembly. They take up to 2 seconds, more with more Parts, unless the Cue says how long: `{device explode 3s}`. Put the Cue early enough in its Beat, or give the Beat a longer `hold`, so that the Beat ends with all Parts settled. Parts with the same `order` move together. Once every Part has an `order` or `explode: false`, those are all the turns, and they fill the time the Cue gives.
- The Part in the middle does not move, so `explode` on it is an error until the Model gives it an `axis`.
- Each takes an optional duration at the end: `{drive xray 1s}`.
- A view takes 1 s and a full orbit 8 s (a quarter 2 s), unless the Cue gives a time: `{device orbit full 12s}`. Leave the Beat as long, or give it a `hold`. To open the Script on a view, put `{device view side 0s}` before its first word.
- Parts in front of the viewed one fade while it is in view, and come back with the next view of something else. What is around it counts as in front; `xray` it first to keep it visible. A Part that the camera passes close to dissolves too, for as long as it is near. A Part with the material `glow`, such as a beam of light, does not fade.
- To show a Part from its best side, give it a view in the Model with `look`. To show it from another side afterwards, `orbit`.
- `focus` zooms the flat picture. Use `view` to go up to a Part.
- `{device light dark}` changes the light on the whole Assembly; `{device light dark 2s}` takes its time. Setups: `studio` (as it starts: a product photo with clear highlights), `soft` (even, hardly any contrast; for reading details) and `dark` (cool and warm outlines; for things that glow). To start in another setup, change it at the first word with `0s`. The background stays the theme's: `dark` looks best on a dark one.
- A shadow falls on an invisible floor under the lowest Part.
- Colours: `own`; `accent`, `warning`, `ink` and `surface` from the theme; `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple`, `pink`, `brown`, `white`, `grey`, `black`.
- Labels follow their Parts as the camera moves and the Assembly opens. They line up beside the product, or above and below it where there is more room there, never over each other; with many, the words get smaller. A line ends on a point of its Part that can be seen. A Part that is hidden, out of the picture or wholly behind others has no label until it is seen again; one faded in front of the viewed Part fades its label too. Their size goes with the height of the instance's area. In Snapshots they are text, also in `.excalidraw`; in the Presentation they are hidden while a presenter turns the product.
- Label only what the narration names, a few at a time: `{device label}` on many small Parts gives small words and long lines.
- The whole instance takes `appear`, `hide`, `dim` and `focus`. `{device dim}` ends every highlight and dim; colours, xray and what is open stay until their own Cue ends them.
- To build a product up Part by Part, start with `visible: false` and let each Part `appear`.
- Do not give an instance the id of one of its Parts: Cues could not tell them apart.
- Without a Style the picture fills its area with the theme's background colour, so it hides what lies under it. List anything drawn over it after it in `stage`.
- In the Presentation a presenter can turn and zoom the product by hand. Doing so while a Beat plays, or Autoplay waits, pauses it, and in a Pause a drag anywhere on the stage turns the product; continuing, or the next step, brings back your camera. The HTML also carries a still of each Beat's settled picture, for devices without WebGL.
- The Model is prepared once, which takes a moment, and again when it or the file changes.
- To show a video on a Part, such as a monitor's screen, give a `footage` instance `on: device.monitor` in place of an `area`. It is drawn on the Part's largest flat face, upright: its top points up, or to the back on a face that lies flat. `turn: 90` (or 180, 270) turns it clockwise. It moves, fades, hides and xrays with the Part, glows like a screen, and plays on its own Cues. Of two faces equally large (the front and back of a panel), the one facing away from the middle of the Assembly wins; if that is the wrong one, make the screen a Part of its own. A Part whose largest flat face is less than a sixteenth of its surface, such as a ball, has none, and `check` says so.
