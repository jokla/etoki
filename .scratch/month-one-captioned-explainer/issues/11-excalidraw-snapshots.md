# 11: Excalidraw Snapshots

**What to build:** Each Snapshot is also exported as an `.excalidraw` file built from the display list: rects and ellipses map to shapes, text to text bound to its container, connections to arrows bound to the shapes they connect, groups to groups. Readable Etoki ids become Excalidraw ids. Only elements visible on the settled frame are exported, with their settled styles. Edits made in Excalidraw never flow back (ADR 0001).

**Blocked by:** 05, 08

**Status:** resolved

- [x] Seam B: the `.excalidraw` file is valid JSON in Excalidraw's format and contains the expected readable ids
- [x] Arrows reference the ids of the shapes they connect
- [x] Hidden elements at the settled frame are absent
- [x] Opened by hand in excalidraw.com, the file looks like the SVG Snapshot and stays editable (recorded in the ticket's comments)

## Comments

- 2026-11-30: Built and merged on month-one-captioned-explainer. The unticked box needs a person.
- 2026-11-30: Hand-checked by the user: all good.
