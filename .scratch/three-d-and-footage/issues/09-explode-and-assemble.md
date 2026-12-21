# 09: Explode and assemble

**What to build:** `explode` and `assemble` for the whole Assembly or one Part. Etoki works out axis, order and distance; `explode` in the Model corrects them, and `explode: false` keeps a Part in place.

**Blocked by:** 08

**Status:** ready-for-agent

- [ ] Seam A: open Parts do not overlap along the main axis
- [ ] Seam A: the outermost Parts leave first and return last
- [ ] Seam A: corrections change only what they name
- [ ] Seam A: `assemble` returns every Part exactly to its place
