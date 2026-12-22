# 04: The Director works outside this repo

**What to build:** the skill stands alone and creates the project when there is none; `etoki skill [--user]` puts it where assistants find it. `init` uses the same code.

**Blocked by:** 03

**Status:** resolved

- [x] No reference to files of this repo; the terms it needs are in it
- [x] It runs `etoki init` when there is no project, and uses the project it is in otherwise
- [x] It copies only what is shown, asks above 25 MB, and keeps `SOURCES.md` with names, not paths
- [x] It may write Parts as code in `assets/`, says that they run with the user's rights, and reads code from others first
- [x] `etoki skill` updates old copies; `--user` lists what it writes
- [ ] Tried in Claude Code in a new project outside the repo, from a short document to Snapshots

## Answer

`src/project/skill.ts` writes the copies, and leaves a skill named "director" that is not Etoki's alone. **Not done:** trying it in Claude Code outside the repo. The `claude` command on the author's machine is not logged in. The steps of the skill were followed by hand instead, in a project outside the repo, up to Snapshots of a new Script; whether an assistant follows them well is left to 07.

## Comments
