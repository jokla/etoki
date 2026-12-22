Status: ready-for-agent

# Spec: 3D Assemblies and Footage

Etoki shows two new kinds of picture. **Footage** is a finished video, such as a recording or a cinematic render, played along with the narration. An **Assembly** is a 3D product that opens up, turns, lights up and changes colour on Cues, live in the Presentation. Footage is in the core; 3D is an optional Plugin. Decisions: [ADR 0004](../../docs/adr/0004-plugins-outside-core.md), [ADR 0006](../../docs/adr/0006-picture-layer-for-pixels.md), [ADR 0007](../../docs/adr/0007-threejs-occt-wasm-replicad.md). Measurements: [3D spike](../../docs/research/three-d-spike.md).

It is built in three stages, each useful by itself: Footage (issues 01–05), live 3D from GLB (06–16), and CAD (17–20). A Blender Plugin gets its own spec.

## Problem Statement

Etoki can only draw flat shapes. An author explaining a physical product cannot show it, let alone open it up to show how it is made. They may have CAD, but CAD files are huge, name their pieces `Body_0437`, carry no materials, and hold internals the author may not want to hand out. They may have a screen recording or a rendered film, but no way to put it in an explainer without cutting it by hand to match the speech, and cutting it again after each edit.

## Solution

An author lists a video as Footage and names its Marks. A Cue plays it up to a Mark, where it freezes while the narration carries on, so every Beat still ends on a settled frame.

An author who installs the 3D Plugin points a Model file at a GLB or STEP file, or at Parts written as code. In it they name the Parts, give them materials and correct how they come apart. Cues then explode the Assembly, move the camera, change the light and pick out Parts. The Presentation draws it live, so a presenter can turn the product by hand.

For Parts that never need opening, the author asks to keep only the **Shell**. Everything that cannot be seen from outside such a Part is removed before anything is rendered, so the HTML file is smaller, drawing is faster, and those insides never leave the author's machine.

The proof is "How a camera sees": a generated camera films a pinwheel and shows it on a monitor (issue 20).

## User Stories

### Footage

1. As an explainer author, I want to show a video file in all or part of the frame, so that a recording or a cinematic render can be part of an explainer.
2. As an explainer author, I want to name Marks in the video and have a Cue play up to one, so that the video follows the narration without being cut.
3. As a viewer, I want the video to freeze on its Mark until the next Cue, so that every pause point is a settled frame.
4. As an explainer author, I want the video's own sound off unless I ask for it, so that it never talks over the narration.
5. As a presenter, I want Footage to play when I step through the Presentation, so that it works like every other animation.

### Assemblies

6. As an explainer author, I want 3D to be a Plugin I choose to install, so that projects without it stay small.
7. As an explainer author, I want to show a GLB file and address its Parts in Cues, so that `{motor highlight}` works as it does in a diagram.
8. As a viewer, I want the product to come apart in order along sensible directions, so that I understand how it fits together.
9. As an explainer author, I want Etoki to work out the explosion and let me correct it, so that I neither place every Part by hand nor accept a messy result.
10. As an explainer author, I want to move between named views, zoom to a Part and orbit, so that the camera helps tell the story.
11. As a viewer, I want whatever blocks the Part being discussed to fade, so that I can see it.
12. As an explainer author, I want named materials and lighting setups, so that CAD without materials looks good.
13. As a viewer, I want labels that follow their Parts and stay sharp, so that I can read them.
14. As an explainer author, I want Footage to play on a Part, such as a monitor's screen, so that a product with a display looks switched on.
15. As a presenter, I want to turn and zoom the product by hand and have it glide back when I step on, so that I can answer questions and carry on.
16. As a presenter on a device that cannot draw 3D, I want a still of each Beat instead, so that the talk goes on.

### CAD

17. As an explainer author, I want to point at a STEP file and have it converted once, so that I need no other tool.
18. As an explainer author, I want to say that a Part never needs opening and keep only its Shell, so that the HTML does not carry insides nobody will see.
19. As an explainer author, I want to make Shell the rule for the whole Assembly and name the exceptions, so that a large product needs only a few lines.
20. As an explainer author, I want to leave Parts out altogether, so that irrelevant or private pieces are never included.
21. As an explainer author, I want to see how much each Part weighs before and after, so that I know where the space goes.
22. As an explainer author, I want an error when a Script tries to open or see into a Shell, so that viewers never find a hollow product.
23. As an explainer author without CAD, I want to write simple Parts as code, so that I can explain a concept product.

### Working with it

24. As the Director, I want a sheet of numbered Parts with names and sizes, so that I can tell what `Body_0437` is.
25. As the Director, I want `etoki check` to name unknown Parts, Marks, views and materials and suggest the closest one, so that I can fix a Script by myself.
26. As an explainer author, I want the same project to give byte-identical files by default, so that CI can still tell when a video changed.
27. As an explainer author, I want to use my graphics card for drafts, so that I am not waiting minutes per try.
28. As an explainer author, I want a warning when the Presentation gets too big to share, and what makes it big, so that I can act on it.

## Implementation Decisions

### Picture layer (core, ADR 0006)

- A Component can declare that it draws a **picture**: pixels for its own area at a given time. Drawing is synchronous; an async step opens its files when it is first seen, and another gets each time's picture ready (a video frame is decoded asynchronously). Repeating a time in any order gives the same picture.
- A frame becomes an ordered list of layers, SVG and pictures, in stage order. `appear`, `hide`, `dim` and the `focus` camera apply to a picture as to any instance. A stage without pictures gives exactly the SVG it gives today.
- A picture Component may also return a display list, drawn over its picture (labels).
- On an instance with no elements, such as Footage, `dim` fades the picture itself and `appear` brings it back. (On an instance with elements, `dim` keeps its meaning: all elements back to normal.)
- Shapes listed after a picture in the stage may lie over it; `check` reports a picture that covers a shape.
- The caption band is always SVG and always on top.

### Footage (core)

- A core Component, `footage`. Its params: `file` (relative to the Script), `marks` (a name mapped to a time), `fit` (`contain` or `cover`), `start`, and `sound` (default false).
- `{teardown play lid-off}` plays at normal speed from where the video stands up to the Mark, then freezes. `{teardown play}` plays to the end. Before its first `play` it shows its `start` frame. Playing longer than the Beat is a check error that says by how much.
- Going to an earlier Mark is a check error; looping is out of scope.
- MP4 with H.264 is supported, decoded by Mediabunny at the exact frame. Other files are a check error that says how to convert them.
- With `sound: true` the video's sound is mixed under the voice, and stops when the video freezes.

### Files and the prepare hook (Plugin API)

- A Plugin's manifest may name a **prepare** module. It runs in Node before rendering, given a Model and the project folder, and returns files plus plain data for the Components. It may ask for a page in the pinned browser. It is never bundled into the page, so CAD libraries stay out of the output.
- Results are cached in `.etoki/`, keyed by the source file's content, the Model and the Plugin's version. `render`, `check`, `snapshot` and `preview` all prepare first, and say what they prepared and how long it took.
- Files reach the render page from the local server, and the Presentation as embedded data.

### Assembly Model (`3d/assembly`)

```yaml
type: 3d/assembly
file: ../assets/device.step     # .glb, .step/.stp, or a .ts file of generated Parts
keep: shell                     # for Parts that do not say otherwise; default "all"
parts:
  cabinet:
    from: ["Cabinet*", "Frame/*"]   # names in the file; * matches any text
    label: Cabinet
    material: white-plastic
  drive:
    from: ["Motor", "Gear*"]
    keep: all
    explode: { axis: x, distance: 1.5, order: 2 }
  packaging:
    from: ["Crate*"]
    keep: none                      # left out of everything
views:
  front: { from: [0, 0.2, 1], look: cabinet }
```

- A Part is an Element. Shapes no Part claims are grouped by the file's own top-level names (or together, see Shell). A shape claimed twice, or a `from` that matches nothing, is an error.
- Lengths in `explode` are relative to the size of the Assembly, so the file's units never matter.

### Shell

- `keep` is `all` (default), `shell` or `none`, set for the Assembly and overridden per Part.
- A Part's Shell is what can be seen from outside **that Part on its own**, with every other Part taken away. Neighbours may move, so what they cover must be kept.
- With `keep: shell` for the whole Assembly, all shapes that no Part claims become **one** Part, `rest`, and its Shell is taken as a whole. So a product's insides vanish without being listed, and only the Parts the author names are kept apart. (Taken one by one, each inner piece would keep its own Shell and little would be saved.)
- A named Part that sits inside another one is kept, because the author named it. If it is never seen in any Beat, `check` suggests `keep: none`.
- What can be seen is found by drawing the Part's triangles in distinct colours from directions all around it, in the pinned software browser. Directions are added until new ones find almost nothing. Triangles next to a visible one are kept too, so that no pinholes appear. See-through materials hide nothing: what is behind a window stays.
- The result is checked against the full Part from directions not used before. If more than 0.1% of the Part's pixels differ, Etoki warns and names the Part.
- Removal happens in the prepare step, so **every** output uses the same geometry. Names of removed shapes are removed too.
- A Shell stays put when the Assembly explodes, unless its `explode` says otherwise; then it moves as one piece.
- These are check errors on a Shell, each saying to set `keep: all`: `explode` aimed at it, `xray`, and a Cue aimed at a shape inside it. A `view` whose camera is inside it is one too.
- `check` lists each Part's triangles before and after, and suggests `keep: shell` for heavy Parts that the Script never opens or sees into.
- What shows through an opening is outside by this definition and is kept. The docs say so: Shell saves space and removes hidden insides, but the author decides whether the result may be shared.

### 3D Plugin (`plugins/3d`)

- Its own package with its own dependencies: three.js, and occt-wasm and replicad as optional ones, asked for only when a project uses them.
- One Component, `3d/assembly`. Actions beyond the core ones: `explode`, `assemble`, `view`, `orbit`, `light`, `colour`, `xray`. The core actions it supports are `appear`, `hide`, `highlight` and `dim`. Views, lights and materials are named, never raw numbers in a Script.
- The automatic explosion takes the Assembly's longest axis as the main one, sends Parts outwards from the middle in the order they are stacked, moves the outermost first, and spaces them so none overlap when open.
- `view` on a Part frames it and fades the Parts between it and the camera.
- Materials: `white-plastic`, `black-plastic`, `brushed-aluminium`, `steel`, `brass`, `copper`, `rubber`, `circuit-board`, `glass` (see-through), `lens` (refracting, more than twice the render time in software), `screen`, `image-sensor` (a camera's chip, shimmering in rainbow colours) and `glow` (gives off its own light and casts no shadow; for light beams and signals). Lighting setups: `studio`, `soft` and `dark`. A Part without a material keeps the file's colour.
- The backdrop is part of the 3D scene, in the theme's background colour, so glass refracts it.
- Prepared geometry is merged by Part and material, then compressed.

### Footage on a Part

- A Footage instance may name a Part instead of an area: `on: device.monitor`. It is then drawn on the Part's largest flat face, turned in steps of 90° by `turn` if needed. Its Cues are unchanged.
- The core knows only that an instance offers a surface; mapping it is the Plugin's job.

### Rendering

- Software rendering is the default. `output.renderer: gpu` or `--gpu` uses the graphics card. `timeline.json` records which was used, and `render` warns that GPU files are not reproducible elsewhere.
- Encoding, frame rate and clips do not change.

### Presentation

- One HTML file with everything embedded. Above 25 MB `render` warns and lists the largest items. `presentation.footage: files` leaves Footage as files next to the HTML.
- 3D is drawn live. Dragging turns it, the wheel or a pinch zooms, and the next step glides back to the Script's camera. On touch screens a swipe that starts on the product turns it; elsewhere it steps, as now.
- Each Beat with 3D also carries a compressed still, shown when WebGL is missing or fails.

### Snapshots

- SVG and PNG hold the picture as an embedded image with labels as SVG over it. `.excalidraw` holds it as an image element with editable labels.

### Director

- `etoki parts <model>` writes a Part sheet: a numbered picture and a list with names, sizes and triangles.
- The Plugin's Director notes cover grouping Parts from the sheet, choosing `keep`, correcting an explosion, and looking at the settled frame of each Beat.

## Testing Decisions

- As before, tests check behaviour at a seam, never internals.
- **Seam A (frame function and check), no browser.** Layer order and visibility; Marks and freezing; Part grouping; the explosion's order and that open Parts do not overlap; camera and state at any time; all check errors with their suggestions. The Component's state at a time is plain data, tested without drawing.
- **Seam B (CLI end to end, pinned browser, software).** Small fixtures: a short clip with its frame number written in the picture, a GLB of a few boxes, a STEP assembly. Frames are read back at known pixels. Two renders are byte-identical. Projects without pictures give the same bytes as before.
- **Shell.** A closed box holding another box keeps only the outer one; behind a `glass` window the inner one stays; beside a neighbour the covered face stays. The removed shapes' names appear nowhere in the HTML.
- 3D tests use small frames (320×180) so that software rendering stays quick.
- **By hand:** the showcase on a phone, in Chrome and Firefox; the look; a real STEP file.
- **Prior art:** `spike/three-d`, `test/plugins.test.ts` and the voice cache tests.

## Out of Scope

- A Blender Plugin, and anything photorealistic in real time.
- Running Unreal or another game engine; its films come in as Footage.
- Picking Parts by clicking, measuring, cross-sections, and moving joints or physics.
- Animations stored inside GLB files.
- Looping, reversing or changing the speed of Footage; formats other than H.264 MP4.
- IGES, STL, OBJ and native CAD formats.
- Hiding what remains visible: a Shell is not a protection scheme.

## Further Notes

- Licences to confirm before shipping at work: OpenCascade, inside occt-wasm and replicad's kernel, is LGPL-2.1. It is an optional install, used only while preparing.
- Not measured yet: large real CAD, phones, and how much a Shell saves on CAD with dense insides. Issue 20 measures them; the 25 MB and 0.1% limits are first guesses to adjust there.
- Examples use generic names and generated or openly licensed CAD.
