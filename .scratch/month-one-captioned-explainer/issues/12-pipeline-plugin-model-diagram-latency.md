# 12: Pipeline example Plugin: Model, diagram in lanes, latency bar

**What to build:** The example Plugin provides the Pipeline Model type (stages with rate, latency and whether they run on the GPU; connections with rates; a time scale for slow motion) and draws it in lanes with rate and latency labels and GPU badges. End-to-end latency is derived from the Model and drawn by a latency bar that supports `reveal`. All names are generic. Adding a stage to the Model re-lays out the diagram.

**Blocked by:** 05, 06

**Status:** resolved

- [x] Seam A: the diagram shows every stage of a fixture Pipeline Model with its labels and GPU badges
- [x] Seam A: the latency bar's value equals the latency derived from the Model, and `reveal` grows it over its transition
- [x] Seam A: adding a stage to the Model adds it to the diagram and changes the derived latency
- [x] The Plugin ships Director notes describing its Model and Components

## Comments

- 2026-11-30: Built and merged on month-one-captioned-explainer (all acceptance criteria met; tests pass).
