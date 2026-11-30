# 01: Script format: models as a map, a stage section, dotted Cue targets

**What to build:** Scripts name their Models (`models` maps a name to a Model file) and declare a `stage`: Component instances, each with an id, a Component type (core or `plugin-name/type`), an optional Model name, parameters, and whether it starts visible. Cue targets may be written `instance.element` when a bare id is ambiguous. This prefactor makes every later ticket easier; it doesn't render anything yet.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The Script schema accepts `models` as a map and a `stage` list, and rejects unknown fields in both with located, fixable messages
- [x] Stage instance ids are checked for uniqueness together with Chapter, Beat and Snapshot ids
- [x] The Cue parser accepts `instance.element` targets and rejects more than one dot with a fixable message
- [x] The frame-scheduling example Script is updated to the new format and still loads
- [x] Existing tests are updated and pass; new tests cover the new fields and target form
- [x] The JSON Schema export includes the new fields

## Comments

- 2026-11-30: Built and merged on month-one-captioned-explainer (all acceptance criteria met; tests pass).
