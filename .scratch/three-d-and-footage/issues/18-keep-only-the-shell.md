# 18: Keep only the Shell of a Part

**What to build:** `keep: all | shell | none` for the Assembly and per Part. A Shell is what can be seen from outside the Part on its own; the rest is removed in the prepare step, so it is in no output. `check` reports each Part's triangles before and after, and suggests `keep: shell` for heavy Parts the Script never opens.

**Blocked by:** 08, 09, 10, 11

**Status:** resolved

- [x] A closed box holding another box keeps only the outer one
- [x] With `keep: shell` for the Assembly and only the lid named, a file listing its inner pieces separately keeps none of them
- [x] A named Part inside another is kept; if no Beat ever shows it, `check` suggests `keep: none`
- [x] Behind a `glass` window the inner box stays
- [x] The face covered by a neighbour stays, and shows when the neighbour moves
- [x] Removed shapes and their names are nowhere in the HTML or the prepared file
- [x] The result differs from the full Part by at most 0.1% of its pixels from directions not used to compute it; above that a warning names the Part
- [x] A Shell stays put when the Assembly explodes, unless its `explode` says otherwise
- [x] Check errors, each suggesting `keep: all`: `explode` or `xray` on a Shell, a Cue aimed inside it, a view from inside it
- [x] Two runs give the same bytes
- [x] The HTML of the test Assembly is smaller, and the report says by how much

## Comments

**Implementation (issue 18).**

- **Core, prepare hook:** `PrepareResult` may return `figures` and `warnings` (lines of text). They are kept in the cache entry (FORMAT 2) and land in `PrepareReport.notes` for prepared and cached Models alike; `preparedLine` prints figures indented under "Prepared …" and warnings as `Warning: <model>: …`, so `render`, `check`, `snapshot` and `preview` all say them. `openPage()` now launches Chromium with the software renderer args (SwiftShader), so what a page measures is the same everywhere.
- **Core, check:** `Component.check` gets `at(time)` (the instance's `DrawContext` at any time, element Cues included) and may return `{ beat?, advice }` besides `{ beat?, problem }`. Advice goes to `Project.advice`; `etoki check` prints it as `Suggestion: …`. Nothing stops on it.
- **Visibility** (`plugins/3d/src/prepare/shell.ts`): each triangle drawn in its own colour (id from `gl_VertexID`) in raw WebGL2 at 384² orthographic, from Halton directions on the sphere in batches of 16 until a batch finds < 0.2% new (max 256). See-through pieces (`glass`, `lens`, BLEND or transmission) are drawn in a second pass with depth test and no depth write, so they hide nothing. Neighbours sharing a corner position with a visible triangle are kept. 24 directions far along the sequence check the result: a pixel differs only where the whole Part's front triangle was removed; above 0.1% a warning names the Part.
- **Repeats:** `shareRepeats(merge(...))` runs first; the Shell is cut from the pieces (new arrays) once per first piece's `indices` object and reused by its repeats with their own materials, so they go on sharing.
- **`rest`:** with `keep: shell` on the Assembly all unclaimed shapes are one Part `rest` (in `everyPart`, so the Part sheet agrees).
- **Prepared data:** `PreparedPart` has `triangles` (kept), `shell?: true` and `inside?: <shell>` (a non-Shell Part not seen at all from outside while closed, with only Shells hiding; others may move). A Shell gets `explode: false` unless its Model says `explode`.
- **Check:** `explode`/`assemble` on a Shell kept in place and `xray` on a Shell are Cue errors (message differs from `explode: false`'s). Per Beat at its settled frame: a Cue (other than explode, assemble, hide) aimed at a Part its Shell hides then (Shell visible and their moved boxes overlap) is an error; a camera inside a visible Shell's moved box after a `view`/`orbit` in that Beat is an error. "A Cue aimed at a shape inside it" was read as a Part inside it: removed shapes are no Elements, so a Cue at one is already "unknown element". Advice: `keep: none` for an inside Part no settled frame shows; `keep: shell` for a non-Shell Part with ≥ 1000 triangles and ≥ 10% of the Assembly that is never xrayed and never has the camera inside it.
- **Figures:** `triangles: K of N kept, P% fewer; part K of N (Shell), …` on every command.
- **Measured** (this machine, loaded, software): prepare of the spike's camera (22,370 triangles, `keep: shell` → one `rest`) 1.55 s against 0.63 s with `keep: all`, keeping 15,618 (30% fewer); as1-oc-214 1.32 s against 0.30 s, keeping 6,748 of 7,068. Both byte-identical on a second run, no warnings.
- **Size:** prepared GLB of the spike's camera 183 KB → 131 KB with `keep: shell` (Presentation HTML 2,048,277 → 1,971,823 bytes, most of it is the runtime and stills). as1-oc-214 got *bigger* (39 KB → 55 KB): in `rest` its two brackets are one Part, so they no longer share geometry. Naming them as Parts (each a Shell) keeps the sharing; the Director notes say so. The test Assembly's HTML is smaller (asserted in `test/assembly-shell-render.test.ts`).
- **Not done:** a Shell is worked out from orthographic views at a distance; a perspective camera very close to a deep opening could in theory see a little more (the check directions and warning are the safety net).
