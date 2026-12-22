# Idea: from source material to an Etoki project

Status: resolved

Now a [spec](spec.md); kept for where it came from. It was: an idea to explore, not a spec and not scheduled. Saved 22 December 2026.

## The idea

Someone uses an AI assistant (Claude Code, Copilot, Antigravity or similar), hands it text, videos, CAD and so on, and asks for an explainer. They may not know Etoki's internals. It should be clear where the project is created, what is in it, and whether it works when moved or shared.

## What we have today

As understood on 22 December 2026; verify before relying on it.

- The Director skill is in `.claude/skills/director` and assumes an Etoki checkout or an installed CLI. Etoki is not on npm.
- A project is `etoki.yaml`, `models/`, `scripts/` and `out/`; `.etoki/` holds the voice and prepared-Model cache. The examples use `assets/`, but the README layout doesn't list it.
- There is no `etoki init`. Nothing says where a new project is created.
- `examples/camera-module` points to the 3D Plugin by relative path (`../../plugins/3d`), so a moved project breaks.
- The skill says it writes only Scripts and Models, so it isn't set up to write assets such as Parts as code, or to copy source material into the project.
- The skill has only been written for Claude Code, as far as we know.

## Questions to explore

1. **Distribution:** how does someone get Etoki, its Plugins and the skill without cloning the repo? Compare the options (npm packages, a Claude Code plugin, others).
2. **Project creation:** where is a project created, and do we need `etoki init`?
3. **Structure:** what goes where, with a clear split between the author's material, what the Director writes, cache and output. What goes in git?
4. **Self-contained:** should a project copy its source material in? What about large videos and CAD, licences and confidential files?
5. **Other assistants:** what would make the Director work outside Claude Code? Check their current documentation rather than assuming.
6. **Safety:** Plugins and Parts as code run on the user's machine. How does that change if an AI writes them or they come from someone else?

## When picking this up

A thinking session: no code changes. Read what `CLAUDE.md` asks for, plus the README, the Director skill and the 3D Director notes. Then say where the description above is wrong, name the two or three decisions that shape the rest with a recommendation for each, and grill the author on them one at a time.
