Status: ready-for-agent

# Spec: styles, icons and infographics

A project picks a **Style** in one line, and every explainer in it is drawn that way: diagrams, infographics, captions and 3D products. Written on 22 December 2026 from the [idea](issues/01-explore-icons-in-diagrams.md), the [research report](../../docs/research/styles-and-icons.md) and the spike in `spike/styles`, whose nine styles the author has seen and chosen.

**Where:** branch `illustrated-styles`, from `master` at `a6bd01e`.

## Problem Statement

Explainers made with the core Components are correct but plain: boxes, arrows and one font. There are no icons and no infographics, and a large project has no way to keep its look the same over many videos other than a colour or two.

## Solution

```yaml
# etoki.yaml
theme:
  style: papercut          # or a file of the project's own: styles/brand.yaml
  accent: "#0b5cad"        # whatever is set here wins over the Style
  products: styled         # or original: Assemblies keep the CAD file's look
```

```yaml
# styles/brand.yaml: only what differs
extends: overprint
inks: ["#ff7a45", "#2f9fc4", "#f7c948"]
paper: "#fff7ec"
```

```yaml
# a Script or Model says what things are, never how they look
nodes:
  - { id: detector, label: Detector, icon: target, tone: 2 }
```

## The author's decisions

- **Nine Styles:** Plain, Sketch, Diorama, Overprint, Aurora, Papercut, Transit, Watercolour, Blueprint. Bauhaus was dropped.
- **The Style also decides how an Assembly is drawn**, so 2D and 3D match. Sketch has no shadow on the floor, Overprint a light grey one, Diorama and Papercut have clear edges.
- **The CAD file's own look stays available**, for the whole project (`products: original`) and for one Model (`look: original`, or `look: styled` against the project).
- Easy to maintain and install, and a project can override a Style or make its own.

## Defaults not discussed

- **Without `style`, nothing changes:** the same bytes as before.
- The Style belongs to the project, not to a Script: that is what keeps a series together.
- **Icons** have short names of Etoki's own (`camera`, `database`), mapped to Tabler (MIT). All of Tabler is there as `tabler:<name>`, and a project's `icons/<name>.svg` comes first. Only the icons used travel in the outputs.
- **Tones** are numbered 1 to 5. A Style gives them their colours. Nodes and items that name none get them in turn.
- `graph` with icons fills its area. A styled `graph` without icons keeps today's layout, drawn in the Style.
- A new core Component, `infographic`: `steps`, `cards`, `list`, `figures` and `compare`. It lays itself out and works without a Style too.
- `etoki check` warns when two tones look the same to a colour-blind viewer, or ink is hard to read on paper, and suggests colours that work.
- `etoki icons <words>` finds icons; `etoki styles [script]` lists the Styles, or draws a Beat of the author's own Script in each.
- `.excalidraw` Snapshots are drawn plainly, in the Style's colours, with icons as editable lines.
- Fonts are shipped with Etoki (all OFL). Letter widths are read from the font files, so layout is the same in Node and in the browser.

## How it is built

- A Component returns a display list that says what things are: an `emblem` (icon and tone), a `link`, a rect or text with a `tone`. The engine turns them into shapes: plain ones, or those of the Style's **material** ([ADR 0009](../../docs/adr/0009-styles-applied-by-the-engine.md)).
- A Style is data (colours, fonts) plus the name of its material (code). Materials are in `src/styles/materials/`, one file each.
- `DrawContext.style` tells a Component and a Plugin's painter what they need to lay out and draw: widths of letters, colours of tones.
- The core knows nothing about 3D: how each Style draws an Assembly is in `plugins/3d`, and a style file may correct it in a block named after the Plugin (`3d:`).

## Testing

At the seams the other features use: the frame function in Node (display list to SVG), `loadProject` for settings and errors, and the built CLI. For each Style: the same frame twice gives the same SVG, everything stays above the caption band, tones can be told apart. The 3D look is tested in the browser by pixels. Existing tests pass unchanged, which holds the promise that nothing changes without a Style.

## Out of scope

- Materials from Plugins, and Styles or icons shared by a Plugin. The look is data already; a material interface that others build on should wait until it has settled.
- Illustrated scenes placed by hand.
- A Style per Script or Chapter.
