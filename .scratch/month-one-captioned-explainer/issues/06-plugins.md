# 06: Plugins: load, validate Models, add Components and actions

**What to build:** Project settings list Plugins by local path or anything npm can install (including git URLs). Etoki bundles each Plugin's TypeScript with esbuild on load, so Plugin authors need no build step. A Plugin contributes Model types (with schemas), Components and Cue actions, and ships Director notes. A fixture Plugin in the tests proves it end to end.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Seam A: a fixture project using a fixture Plugin's Component and Model renders the Plugin's elements
- [ ] A Model that fails its Plugin's schema is reported with file and field location
- [ ] A missing Plugin, or a stage entry naming a Component type no Plugin provides, is reported clearly
- [ ] A Plugin-provided Cue action works and is validated like core actions
- [ ] The Plugin's Director notes are discoverable from the loaded project (for ticket 15)
