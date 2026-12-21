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
  screws: { from: ["Frame/Screw*"] }
  packaging: { from: ["Crate*"], keep: none }
views:                          # places for the camera: {device view front}
  front: { from: [0, 0.2, 1] }
  motor: { from: [1, 0.3, 0.5], look: drive }
```

- **Parts** are what Cues can address. Name the ones the narration talks about; you need not list the rest.
- **`from`** names shapes or groups at any depth of the file, exactly as written there, capitals included. `*` matches any text within a name. `Frame/Motor` is the `Motor` directly inside `Frame`. Everything under a name goes with it.
- Shapes that no Part claims become Parts by themselves, one per outermost name in the file. Their ids are those names in lowercase with dashes: `Body_0437` is `body-0437`. `etoki check` lists all ids when a Cue names one that does not exist.
- A shape can be in one Part only, and every pattern must match something. The errors name the shapes and the closest name.
- **`keep: none`** leaves a Part out of every output, its name included. At the top level of the Model it goes for everything that does not say `keep: all`, so only the Parts you list with that are shown.
- **`views`** name sides to look from. `from` is a direction, as seen from the product: x to the right, y up, z to the front. Only the direction counts; Etoki works out the distance. `look` is the Part to show, or the whole Assembly without it.

## Component `3d/assembly`

Shows the whole Assembly from the front, slightly above and to the right, as large as its area allows, until a Cue moves the camera. It needs a `model` and takes no `params`.

| Cue on a Part | What it does |
| --- | --- |
| `{drive appear}`, `{drive hide}` | fades it in or out |
| `{drive highlight}` | makes it shine in the theme's accent colour |
| `{drive dim}` | keeps it clear and fades all other Parts |
| `{drive colour red}` | paints it; `{drive colour own}` gives its own colours back |
| `{drive xray}` | makes it see-through, with what is inside and behind it; `{drive xray off}` closes it |
| `{drive view}` | goes up to it, on the side the camera is on, and fades the Parts in front of it |

| Cue on the Assembly | What it does |
| --- | --- |
| `{device view front}` | goes to a view of the Model; `{device view}` goes back to where the camera began |
| `{device orbit}` | goes a quarter of the way round what is in view, to the right; `{device orbit left half}` as far as it says (`quarter`, `half` or `full`) and to the left |

- Each takes an optional duration at the end: `{drive xray 1s}`.
- A view takes 1 s and a full orbit 8 s (a quarter 2 s), unless the Cue gives a time: `{device orbit full 12s}`. Leave the Beat as long, or give it a `hold`.
- Parts in front of the viewed one fade while it is in view, and come back with the next view of something else. What is around it counts as in front; `xray` it first to keep it visible.
- To show a Part from its best side, give it a view in the Model with `look`. To show it from another side afterwards, `orbit`.
- `focus` zooms the flat picture. Use `view` to go up to a Part.
- Colours: `own`; `accent`, `warning`, `ink` and `surface` from the theme; `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple`, `pink`, `brown`, `white`, `grey`, `black`.
- The whole instance takes `appear`, `hide`, `dim` and `focus`. `{device dim}` ends every highlight and dim; colours and xray stay until their own Cue ends them.
- To build a product up Part by Part, start with `visible: false` and let each Part `appear`.
- Do not give an instance the id of one of its Parts: Cues could not tell them apart.
- The picture fills its area with the theme's background colour, so it hides what lies under it. List anything drawn over it after it in `stage`.
- The Model is prepared once, which takes a moment, and again when it or the file changes.
