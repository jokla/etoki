# 01: Script format: models as a map, a stage section, dotted Cue targets

**What to build:** Scripts name their Models (`models` maps a name to a Model file) and declare a `stage`: Component instances, each with an id, a Component type (core or `plugin-name/type`), an optional Model name, parameters, and whether it starts visible. Cue targets may be written `instance.element` when a bare id is ambiguous. This prefactor makes every later ticket easier; it doesn't render anything yet.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The Script schema accepts `models` as a map and a `stage` list, and rejects unknown fields in both with located, fixable messages
- [ ] Stage instance ids are checked for uniqueness together with Chapter, Beat and Snapshot ids
- [ ] The Cue parser accepts `instance.element` targets and rejects more than one dot with a fixable message
- [ ] The frame-scheduling example Script is updated to the new format and still loads
- [ ] Existing tests are updated and pass; new tests cover the new fields and target form
- [ ] The JSON Schema export includes the new fields
