# Idea: icons and illustrated scenes

Status: needs-triage
Type: prototype

An idea to explore, not a decision and not planned work.

## Why

The first explainer about Etoki itself was built from core Components only. Its `graph` diagrams were correct, but the author found them too basic to look at and asked for icons and simple infographics. The core has neither, so a new user who wants them would have to write a Plugin.

## What was tried

A throwaway prototype, outside this repo: a Plugin with one Component, a `scene`, and 21 icons drawn from the display list's own shapes (rectangles, ellipses, lines, text). It needed no change to the core, no image files and no new packages. Icons popped in on `appear`, some moved on `play`, and curved arrows took `flow`. A 57 s explainer rendered with it at 1080p.

Its limits:

- Every icon is placed by hand (`x`, `y`), so the Director has to look for overlaps itself; `graph` lays itself out.
- Its colours are fixed and ignore the project's `theme`.
- Some icons only fit that one video.
- It has no tests, and only one explainer has used it.

## Directions to explore

1. **Icons in the core `graph`:** an optional `icon` and `tone` on a node, with a small generic set (document, code, person, database, gears, video and the like). Layout stays automatic, and Scripts without them look the same.
2. **Illustrated scenes as an official Plugin**, `plugins/infographic`: generic, so [ADR 0004](../../../docs/adr/0004-plugins-outside-core.md) allows it in this repo, outside the core.

The leaning is to start with 1, and to move scenes towards the core only if several explainers need them.

## Questions to answer

- Can the Director use it reliably, above all without automatic layout?
- Which icons are generic enough? Their names become part of the Script format, so they are hard to remove later.
- Draw our own icons, or use an existing set? If existing, under which licence, and can the display list, which has no curved paths, draw it?
- How do tones follow from the `theme`?
- Do the icons stay editable in the `.excalidraw` Snapshots? The prototype did not check this.
