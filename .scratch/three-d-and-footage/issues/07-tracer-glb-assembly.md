# 07: Tracer bullet: a GLB Assembly to an MP4

**What to build:** The `plugins/3d` package with the `3d/assembly` Model type and Component. A small GLB appears, lit and framed, on the theme's background. Prepared geometry is merged by Part and material and compressed.

**Blocked by:** 06

**Status:** resolved

- [x] Seam B: the Assembly's pixels are where expected in a 320×180 frame
- [x] Seam B: two software renders are byte-identical
- [x] A project that does not use the Plugin has no three.js in its output
- [x] Merging does not change the picture and leaves at most one piece per Part and material

## Comments

**21 December 2026.** Done.

- **Install:** `plugins/*` are npm workspaces, so one `npm install` at the root, one lockfile, and packages hoisted to the root `node_modules`. three.js moved from the root to `plugins/3d`, at an exact version, because its version decides the pixels. The CAD libraries are still the root's, for the spike.
- **Plugin names may start with a digit**, or `3d/assembly` was not a valid type.
- **Layout.** `src/state.ts` and `src/camera.ts` give the state at a time as plain data, without three.js. `src/prepare` turns a file into shapes (`shapes.ts`), groups them (`parts.ts`), sizes, merges and writes them. `src/draw` builds the scene, and has its own files for materials and lighting.
- **Shapes** are the meeting point of preparing: triangles in the Assembly's space with the names that lead to them. STEP import, the `parts` map and Shells work on these, not on glTF nodes.
- **Assembly units:** the prepared Assembly's longest side is 1 and its centre the origin. The camera, and later `explode` distances and shadows, need no knowledge of the file's units. The original size is not kept; the Part sheet (15) has to add it to the prepared data. Sizing comes after grouping, so that Parts left out (08) do not count.
- **Parts for now** are the file's outermost names; a root that only holds everything is skipped, and nodes of the same name are one Part. They are not Elements yet.
- **Merging puts every shape in place**, so repeated Parts do not share geometry in the prepared file. Issue 17 has to keep a transform per Part if that is to hold there too.
- Positions keep 16 bits over the whole Assembly and normals 12. The spike's camera module goes from 1087 KB to 248 KB, and its 469 primitives to one per Part and material.
- Lines, points, animations and skins in a file are ignored. Draco and KTX2 are errors that say what to export instead.
- The picture is opaque and hides what is under it in the stage, since the backdrop is part of the 3D scene.
