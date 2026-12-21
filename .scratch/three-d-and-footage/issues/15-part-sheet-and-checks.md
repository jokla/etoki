# 15: The Part sheet

**What to build:** `etoki parts <model>` writes a numbered picture of the Parts and a list with names, sizes, triangles and the shapes nobody claimed. The Plugin's Director notes explain how to go from a raw CAD file to a good Model.

**Blocked by:** 08

**Status:** ready-for-human

- [x] Every Part and unclaimed shape is on the sheet and in the list under the same number
- [x] Small Parts are readable (shown enlarged)
- [ ] By hand: the Director groups and names the Parts of an unfamiliar GLB from the sheet alone (recorded in Comments)

## Comments

**21 December 2026.** Built; only the by-hand criterion is left.

- **By hand (author):** give a fresh reader the sheet of an unfamiliar GLB or STEP file, `part-sheet.png` and `parts.md` only (for as1-oc-214, `/tmp/claude-1000/s/383761541148/scratchpad/reference/part-sheet/`, made with no names beyond the file's), and check that they can write the Model's `parts` for it. Record the result here.
- **Command:** `etoki parts <model.yaml> [--out folder]` takes a Model file (type and `file` are enough), writes `part-sheet.png`, `part-sheet-2.png`, ... and `parts.md` into `<project>/out/parts/<model>/`, prints the list. A Plugin makes the sheet with a `sheet` module (package.json `etoki.sheet`), which runs like `prepare` (same function type, same bundling) and through the same cache, in its own `.etoki/prepared/<model>.sheet` folder (`Preparer.prepare(model, 'sheet')`). Its `data.text` is the list and its files the pages.
- **Entries:** claimed Parts in the Model's order, then the unclaimed shapes grouped by outermost name, in the file order. If there are fewer than 8 such groups they are split by the next name level, level by level, up to 80 entries; then the entry's name is its path. Parts with `keep: none` are on the sheet, marked. `everyPart` in `prepare/parts.ts` gives all Parts with `claimed` and `leftOut`; `groupShapes` is a filter over it.
- **Picture:** drawn without three.js by a small software rasteriser (`src/sheet/raster.ts`, flat shading, same bytes each time); only text and compositing use the page `openPage()` gives. A tile per entry is drawn alone and fitted, so a screw is as large as the housing; a thumbnail shows where it sits, and entries hidden from the front are named under the overview.
- **Sizes:** in the file's units after `up`: metres for a GLB (glTF's rule), millimetres for STEP and code (the kernel gives metres, CAD authors think in millimetres; a STEP file in inches still shows millimetres).
- **Triangles in one place for 18:** `countTriangles(shapesOrPieces)` in `prepare/triangles.ts` takes anything with `indices`. `readAssemblyFile(model, source)` (`prepare/read.ts`) is the shared start of `prepare.ts` and the sheet.
- The sheet is not part of `check`; 18 adds before and after figures there.

- Fresh-reader trial (21 Dec 2026): a new agent given only the as1-oc-214 sheet (`part-sheet.png`, `part-sheet-2.png`, `parts.md`, Model with no names) described it as a base plate with two identical L-brackets, a 200 mm rod held by two end nuts, and three nut-and-bolt sets per bracket, and wrote a `parts:` map grouping them that way (base, two brackets, rod, rod nuts, bolts per bracket). That matches the file's own structure. Gaps it named: entries hidden from the front (2, 9, 10) have no highlighted locator in their tiles, so it placed them by name only; a second overview from behind would fix that. Identical repeats (4-6, 9-11) can be told apart only by colour. The author decides whether this meets the criterion.
