# 06: The install test, and a README for newcomers

**What to build:** `npm run test:install` as in the spec's Seam B, and a README that starts with how to make a video. Working on Etoki itself moves to `CONTRIBUTING.md`, and `docs/publishing.md` is the checklist for publishing.

**Blocked by:** 03, 04, 05

**Status:** resolved

- [x] The test passes in an empty folder with its own `HOME`, and cleans up
- [x] The quick half takes about a minute; voice and 3D can run beside it
- [x] The README's first screen: what it is, the commands, what gets downloaded and how big, what to ask the assistant
- [x] It says that only Linux is tested, and how to use the package files while Etoki is private
- [x] The project layout lists `assets/` and `SOURCES.md`; PLAN.md's "A user's project" agrees
- [x] `docs/publishing.md` names the permission, the npm name, `private`, and the default of `init`

## Answer

`npm run test:install`, with `-- voice` and `-- 3d`: 14 s, 14 s and 33 s side by side.

## Comments
