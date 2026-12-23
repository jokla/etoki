# Styles are applied by the engine; Components say what things are

A Style has to reach everything in an explainer: core Components, those of private Plugins, captions and 3D. So Components do not draw in a Style. They return a display list as before, which may now also say what something is: an `emblem` (an icon with a tone), a `link` between two places, a box or a figure with a tone. After a Component has drawn, the engine replaces these with shapes, plainly or in the Style's **material**, and does the same to the boxes, arrows and text of Components that know nothing about Styles.

A Style is data: colours, five tones, fonts, and the name of its material. A material is code, a handful of pure functions that return SVG for one emblem, box, link or backdrop. A project changes the data in a few lines (`extends: overprint`) and never needs the code.

3D stays outside ([ADR 0006](0006-picture-layer-for-pixels.md)): the core gives Plugins the Style through `DrawContext.style`, and how a Style draws an Assembly is in `plugins/3d`. A style file may hold a block named after a Plugin, which the core passes on without reading it.

## Considered Options

- **Each Component draws each Style:** nine times the code, and a Plugin's Components would look foreign in every one.
- **CSS or SVG filters over a finished frame:** cannot change a layout or a line's path, is slow, and differs between browsers.
- **A drawing library (rough.js and the like):** covers one of the nine looks, and what it draws is widely recognised as its own.

## Consequences

A material's SVG uses gradients, clips and blending that the display list has no words for. It travels in the list as one `art` node, which only the engine makes. An `.excalidraw` Snapshot cannot carry it, so it is drawn from the same Script without the Style, in the Style's colours.

Without a Style the pass changes nothing, byte for byte; the hashes in the tests hold it to that.
