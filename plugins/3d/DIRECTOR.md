# 3D

Shows a physical product, an **Assembly**, in 3D.

## Model `3d/assembly`

```yaml
type: 3d/assembly
file: ../assets/device.glb      # relative to the Model file; Y up, any units
parts:
  drive:                        # the Part's id, which Cues name: {drive highlight}
    from: ["Motor", "Gear*"]    # names in the file
    label: Drive unit           # its name on screen; the id by default
    material: brushed-aluminium # what it is made of; as in the file by default
  screws: { from: ["Frame/Screw*"] }
  packaging: { from: ["Crate*"], keep: none }
```

- **Parts** are what Cues can address. Name the ones the narration talks about; you need not list the rest.
- **`from`** names shapes or groups at any depth of the file, exactly as written there, capitals included. `*` matches any text within a name. `Frame/Motor` is the `Motor` directly inside `Frame`. Everything under a name goes with it.
- Shapes that no Part claims become Parts by themselves, one per outermost name in the file. Their ids are those names in lowercase with dashes: `Body_0437` is `body-0437`. `etoki check` lists all ids when a Cue names one that does not exist.
- A shape can be in one Part only, and every pattern must match something. The errors name the shapes and the closest name.
- **`material`** gives a whole Part one material in place of all the file gave it. CAD files rarely carry any, so set it for every Part the viewer looks at. A Part without one keeps the file's colours.
- **`keep: none`** leaves a Part out of every output, its name included. At the top level of the Model it goes for everything that does not say `keep: all`, so only the Parts you list with that are shown.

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
| `glow` | lamps, light beams, signals: gives off its own light and casts no shadow. Amber; `{beam colour red}` changes it |

## Component `3d/assembly`

Shows the whole Assembly from the front, slightly above, as large as its area allows. It needs a `model` and takes no `params`.

| Cue on a Part | What it does |
| --- | --- |
| `{drive appear}`, `{drive hide}` | fades it in or out |
| `{drive highlight}` | makes it shine in the theme's accent colour |
| `{drive dim}` | keeps it clear and fades all other Parts |
| `{drive colour red}` | paints it; `{drive colour own}` gives its own colours back |
| `{drive xray}` | makes it see-through, with what is inside and behind it; `{drive xray off}` closes it |

- Each takes an optional duration at the end: `{drive xray 1s}`.
- `{device light dark}` changes the light on the whole Assembly; `{device light dark 2s}` takes its time. Setups: `studio` (as it starts: a product photo with clear highlights), `soft` (even, hardly any contrast; for reading details) and `dark` (cool and warm outlines; for things that glow). To start in another setup, change it at the first word with `0s`. The background stays the theme's: `dark` looks best on a dark one.
- A shadow falls on an invisible floor under the lowest Part.
- Colours: `own`; `accent`, `warning`, `ink` and `surface` from the theme; `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple`, `pink`, `brown`, `white`, `grey`, `black`.
- The whole instance takes `appear`, `hide`, `dim` and `focus`. `{device dim}` ends every highlight and dim; colours and xray stay until their own Cue ends them.
- To build a product up Part by Part, start with `visible: false` and let each Part `appear`.
- Do not give an instance the id of one of its Parts: Cues could not tell them apart.
- The picture fills its area with the theme's background colour, so it hides what lies under it. List anything drawn over it after it in `stage`.
- The Model is prepared once, which takes a moment, and again when it or the file changes.
