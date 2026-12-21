# 18: Keep only the Shell of a Part

**What to build:** `keep: all | shell | none` for the Assembly and per Part. A Shell is what can be seen from outside the Part on its own; the rest is removed in the prepare step, so it is in no output. `check` reports each Part's triangles before and after, and suggests `keep: shell` for heavy Parts the Script never opens.

**Blocked by:** 08, 09, 10, 11

**Status:** ready-for-agent

- [ ] A closed box holding another box keeps only the outer one
- [ ] With `keep: shell` for the Assembly and only the lid named, a file listing its inner pieces separately keeps none of them
- [ ] A named Part inside another is kept; if no Beat ever shows it, `check` suggests `keep: none`
- [ ] Behind a `glass` window the inner box stays
- [ ] The face covered by a neighbour stays, and shows when the neighbour moves
- [ ] Removed shapes and their names are nowhere in the HTML or the prepared file
- [ ] The result differs from the full Part by at most 0.1% of its pixels from directions not used to compute it; above that a warning names the Part
- [ ] A Shell stays put when the Assembly explodes, unless its `explode` says otherwise
- [ ] Check errors, each suggesting `keep: all`: `explode` or `xray` on a Shell, a Cue aimed inside it, a view from inside it
- [ ] Two runs give the same bytes
- [ ] The HTML of the test Assembly is smaller, and the report says by how much
