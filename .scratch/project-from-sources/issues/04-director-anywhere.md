# 04: The Director works outside this repo

**What to build:** the skill stands alone and creates the project when there is none; `etoki skill [--user]` puts it where assistants find it. `init` uses the same code.

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] No reference to files of this repo; the terms it needs are in it
- [ ] It runs `etoki init` when there is no project, and uses the project it is in otherwise
- [ ] It copies only what is shown, asks above 25 MB, and keeps `SOURCES.md` with names, not paths
- [ ] It may write Parts as code in `assets/`, says that they run with the user's rights, and reads code from others first
- [ ] `etoki skill` updates old copies; `--user` lists what it writes
- [ ] Tried in Claude Code in a new project outside the repo, from a short document to Snapshots

## Comments
