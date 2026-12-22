# 11: Named materials and lighting setups

**What to build:** The materials and lighting setups the spec lists, and the `light` action. Glass and lenses refract the backdrop. Shadows fall on an invisible floor.

**Blocked by:** 08

**Status:** resolved

- [x] Every material and setup has a reference picture the author has approved (recorded in Comments)
- [x] A Part without a material keeps the file's colour
- [x] An unknown material or setup is an error with the closest name
- [x] `etoki render` mentions refracting lenses as the reason when software rendering is slow

## Comments

**21 December 2026.** Built. **What is needed from the author:** run `npm run reference:3d` and look at `out/reference/materials.png` (the 12 materials) and `out/reference/lights.png` (the 3 setups, on a light and a dark background); full-size pictures lie beside them. Approve each, or say what to change. Then tick the first criterion and record the approval here.

- **Where they are defined:** names in `plugins/3d/src/materials.ts` and `src/light.ts`; looks in `src/draw/materials.ts` (colour, roughness), `src/draw/surfaces.ts` (patterns worked out in the shader) and the `SETUPS` table in `src/draw/lighting.ts`.
- **Nothing is fetched.** The room that surfaces mirror, the streaks and the circuit board are computed in code.
- **`glass` does not refract; `lens` does.** This issue says both do, the spec only `lens`, and that only `lens` is slow. Refraction needs a second pass over the whole picture, and faded or xrayed Parts vanish behind it. The background and other Parts do show through `glass`.
- **A `material` replaces everything the file gave the Part,** its textures and colours too, so they are not in the output. Shapes that no Part claims cannot have one. The prepared GLB has the material's name in place of a material.
- **`light` is an action on the whole Assembly.** The state is how much of each setup there is, so changes ease from wherever they are. There is no setting for the first setup, since the spec has none: `{device light soft 0s}` on the first word does it.
- **The floor** is under the lowest Part wherever the Parts are, hidden ones included, so it moves only when Parts do. Its shadow fades with a fading Part and towards the edges of the picture. From below, the floor is not there.
- **"Slow"** means slower than real time. A Component may say why with the new optional `slow()`; `render` adds it to its warnings after a software render. It also covers materials in the file that let light through.
- The highlight and the see-through colours of issue 08 were kept as they are.

**21 December 2026, approval.** The author approved the twelve materials and the `studio` and `dark` setups as drawn, and asked for `soft` to be clearly flatter, because it looked like `studio`. `soft` now has an even room with no lamps, an almost-zero key light (power 0.03; 0 would divide by zero when the key light's colour is worked out and draw everything black) and a faint shadow: faces of a white body differ little, metal mirrors no lamps. Redrawn with `npm run reference:3d -- <folder> --only=studio,soft,dark` and approved on that basis.
