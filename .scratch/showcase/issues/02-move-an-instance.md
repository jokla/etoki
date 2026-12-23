# 02: Move an instance

**What to build:** A Cue that moves a stage instance from its area to another place and back, evenly, in the time the Cue gives.

**Blocked by:** 01

**Status:** resolved

To start from: places named on the instance, as views are on an Assembly, and `{logo move corner 1s}`, then `{logo move home 1s}`.

- [x] An ADR or a line in the glossary, if the name or the shape of it is a decision others will ask about
- [x] Works for shapes, Footage and Assemblies; what is drawn over a picture, such as labels, goes along
- [x] `play`, `view` and `hide` work during and after it; going back in a Presentation puts it back
- [x] `etoki check` names a place that does not exist, and an overlap with another instance at the new place as it does for areas
- [x] An Assembly at rest in a corner is not drawn again on each frame, and one that moves keeps the size of its canvas: a changing size made the opening stick in Firefox
- [x] With two Assemblies on screen, a drag in a Pause turns the one under the pointer. A logo in the corner does not make every Pause say "drag to turn"
- [x] The Director's skill, the README and `etoki notes` tell of it; tests without a browser and in pinned Chromium

## Comments

Done. ADR 0012 records the named places.
