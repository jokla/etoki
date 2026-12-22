# 09: Explode and assemble

**What to build:** `explode` and `assemble` for the whole Assembly or one Part. Etoki works out axis, order and distance; `explode` in the Model corrects them, and `explode: false` keeps a Part in place.

**Blocked by:** 08

**Status:** resolved

- [x] Seam A: open Parts do not overlap along the main axis
- [x] Seam A: the outermost Parts leave first and return last
- [x] Seam A: corrections change only what they name
- [x] Seam A: `assemble` returns every Part exactly to its place

## Comments

**21 December 2026.** Done.

- **Where:** `src/prepare/explosion.ts` works out once, while preparing, where each Part goes and its turn (`PreparedPart.open`, `PreparedAssembly.steps`). `src/explode.ts` carries out the Cues.
- **The middle stays:** the longest Part that reaches across the Assembly's middle. If there is none, both halves move. `explode` on a Part that does not move is a check error.
- **No two open Parts share a stretch of the main axis**, not even those side by side. Four feet therefore come out one by one; grouping them into one Part keeps them together.
- **Additions to the spec:** `axis` also takes a way (`-x`, `+y`), because a `distance` alone could not say which. Parts sent along the same axis line up there, so giving every Part the same `axis` opens the whole Assembly that way.
- **`explode: false` and overlap** can contradict each other. Others keep their places unless they would end up in the Part that stays; then they go around it.
- **`distance` is the author's word:** it can make Parts overlap, and nothing reports that.
- **Order:** an `order` after the last turn adds a turn, so all share the Cue's time with one more. Otherwise a correction leaves the other Parts' timing alone.
- **Time:** without a duration, 0.8 s for one Part and up to 2 s for the Assembly. A Cue late in its Beat can still be moving on the settled frame; `check` does not say so, as with every transition.
- **The camera** does not follow yet, so an open Assembly leaves the picture until issue 10 uses `boxAt` or `openBox`.
- **In the core:** `checkCue` now also gets the Model.
