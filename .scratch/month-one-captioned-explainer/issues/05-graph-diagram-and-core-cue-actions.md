# 05: Graph diagram Component and the core Cue actions

**What to build:** A core graph diagram Component draws nodes and connections from its parameters or a Model, laid out automatically with dagre. The core Cue actions work on it with eased default transitions (about 0.4 s, overridable): `appear`, `hide`, `highlight`, `dim` (everything else fades back), `pulse`, `flow` (a token travels along a connection) and `focus` (the camera pans and zooms to a target; `focus all` resets). Element state carries over from Beat to Beat.

**Blocked by:** 02

**Status:** resolved

- [x] Seam A tests for each action: element state attributes before, during and after the transition
- [x] Seam A: `flow` places a token along the named connection at the expected fraction of its path mid-transition
- [x] Seam A: `focus` changes the stage viewBox to frame the target, and `focus all` restores it
- [x] Seam A: adding a node to the input changes the layout without errors and keeps ids stable
- [x] Components declare which actions each element supports; the check (once ticket 03 lands, or a local validation now) rejects unsupported ones

## Comments

- 2026-11-30: Built and merged on month-one-captioned-explainer (all acceptance criteria met; tests pass).
