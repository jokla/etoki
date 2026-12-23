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

## Comments

**22 December 2026, research done.** Report: [docs/research/styles-and-icons.md](../../../docs/research/styles-and-icons.md). Spike: `spike/styles`. Answers to the questions above, as proposals still to be decided:

- **Reliable for the Director:** Components that lay themselves out (`graph` with icons, and an `infographic` for steps, cards, figures and comparisons). Hand-placed scenes are not proposed.
- **Which icons:** a short list of Etoki's own names mapped to Tabler (MIT), plus the project's `icons/` folder.
- **Drawing them:** the display list gains a curved `path`.
- **Tones:** five numbered tones, whose colours come from the style.
- **Excalidraw:** icons stay editable, as plain lines (checked in the real Excalidraw library with the first version of the spike, not with the second).

**Same day, second version.** The first ten styles were judged average and are replaced by eight, each with its own material, movement and layout that fills the Stage: Diorama, Overprint, Aurora, Papercut, Transit, Watercolour, Bauhaus and Blueprint. A project overrides one in a few lines.

**Same day, two more styles and 3D.** Plain and Sketch bring the styles to ten. Sketch follows research on how a hand moves. The style now also decides how an Assembly is drawn, with one shader for all ten, so 2D and 3D match. `npm run demo -- film` and `-- html` in `spike/styles` make a narrated video and a Presentation with a style switcher. Still a spike: `src/` and `plugins/` are unchanged.

**Same day, after feedback.** Bauhaus is dropped, which leaves nine styles. In 3D, Sketch has no floor shadow, Overprint a light grey one, and Diorama and Papercut have clearer edges. Products can keep the CAD file's own look, for a whole project (`products: original`) or for one Model (`look: original`); see "Keeping the original look" in the report.

**Same day, built.** On the branch `illustrated-styles`, by the [spec](../spec.md): the nine Styles, icons and tones in `graph`, the Component `infographic`, style files, styled Assemblies with `products` and `look`, `etoki styles` and `etoki icons`, with tests and docs. `examples/smart-camera` uses all of it. The spike in `spike/styles` stays as the record of how the Styles were found; `src/styles` is what counts.
