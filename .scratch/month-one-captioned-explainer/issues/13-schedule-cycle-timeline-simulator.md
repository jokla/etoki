# 13: Schedule cycle: timeline Component, `play`, scheduler simulation

**What to build:** The Pipeline Model gains a schedule (cycle length; per AI model: rate, offset, period). A deterministic simulator in the Plugin works out, for one cycle, which frame goes to which model and when the GPU is busy. A timeline Component draws lanes over time with these blocks and a moving "now" line; `play <from>..<to>` advances it through a range of its own clock.

**Blocked by:** 12

**Status:** resolved

- [x] Seam A: for a fixture schedule, frame 0 is assigned to the expected model, starting at 0 ms and lasting that model's latency; an unassigned frame shows as idle
- [x] Seam A: a schedule that makes GPU work overlap is shown visibly as an overlap
- [x] Seam A: during `play 0ms..16.7ms` the now line moves from 0 to 16.7 ms on the timeline's clock
- [x] Changing a model's rate in the Model changes the blocks without touching the Script

## Comments

- 2026-11-30: Built and merged on month-one-captioned-explainer (all acceptance criteria met; tests pass).
