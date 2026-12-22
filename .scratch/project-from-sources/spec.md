Status: ready-for-agent

# Spec: easy start, from source material to an Etoki project

Someone who does not know Etoki gets from nothing to a first narrated video with one command, then asks their AI assistant for their own. The project they get is one folder that works when it is moved or shared. Written on 22 December 2026 from the [idea](idea_portable_project_creation.md); the four points under "The author's decisions" were settled with the author that day.

**Where:** branch `easy-start`, from `master` at `c35d430`, in a PR of its own.

## Problem Statement

Etoki can only be used from a checkout of a private repo. Tried on 22 December 2026 by packing it and installing it in an empty folder:

| Found | Detail |
|---|---|
| It cannot be packed as it is | The package is 99.6 MB and 606 files: everything that is not git-ignored |
| The install is heavy | 832 MB, of which 548 MB is `onnxruntime-node` and 45 MB `sharp`. Nothing uses them: with both removed a voiced project still rendered, from 239 MB |
| The first command fails | Without its Chromium, `etoki render` ends in Playwright's stack trace |
| Versions drift | `^1.55.0` installed Playwright 1.66.1, where the repo has 1.65.1: another Chromium, so possibly other bytes from the same Script |
| Nothing creates a project | There is no `etoki init`; the README's layout does not list `assets/` |
| A moved project breaks | The examples list the 3D Plugin by a path out of the project |
| The Director only works in the checkout | The skill sits in `.claude/skills`, points to this repo's `GLOSSARY.md`, and may write only Scripts and Models |
| The licence text is missing | `package.json` says Apache-2.0, but there is no `LICENSE` file, and the bundles contain others' code |

The 3D Plugin needs little: packed (93 kB) and listed as `etoki-plugin-3d`, it checked `examples/camera-module` outside the repo without a change.

## Solution

```
npx etoki init my-video        a folder with a small Script that works, Etoki at a fixed
                               version, and the Director for the user's assistant
cd my-video
npx etoki render scripts/hello.yaml
"Make an explainer from docs/design.md"     to Claude Code, Copilot, Codex, ...
```

Or without starting from a project: `etoki skill --user` installs the Director once, and then the assistant creates the project itself, by calling the same `etoki init`.

Until Etoki is published, `npm run pack` makes the package files, and the same commands work from those.

## User Stories

1. As a newcomer, I want one command that gives me a project that renders, so that I see a video before I learn anything.
2. As a newcomer, I want to be told what will be downloaded and how big it is, so that a long wait does not look like a fault.
3. As a newcomer, I want to ask my assistant for a video from my own document, without knowing Scripts, Models or Cues.
4. As a user of Copilot, Codex, Cursor or Gemini CLI, I want the Director to work there too.
5. As someone with a CAD file, I want to add 3D when I need it, and not pay for it before.
6. As an author, I want to move, zip or commit my project and have it still work, with the same Etoki version.
7. As an author with confidential sources, I want to know what was copied into the project before I share it.
8. As the owner, I want to give Etoki to a few people as files while the repo is private, and to publish later without redoing the work.

## The author's decisions

- **Prepare only, stay private.** This PR makes the packages ready and tests them from files. Nothing is published and the repo stays private. `"private": true` stays in both `package.json` files, so `npm publish` refuses.
- **Both ways in from the start:** `etoki init` is the base, and the Director installed for a user calls it.
- **3D is opt-in**, a package of its own: `etoki init --3d`, or one `npm install` later.
- **Copy only what is shown.** Videos, images and CAD files that a Script uses are copied into `assets/`. Documents that were only read are listed by name, not copied. The Director asks before copying a big file.

## Defaults not discussed

The author may overrule them.

### The project

```
my-video/
  etoki.yaml           settings: Plugins, theme, voice
  scripts/hello.yaml   the sample; the Director adds others beside it
  models/              about the subject
  assets/              videos and CAD files that a Script shows, and Parts as code
  SOURCES.md           what the explainers were made from
  README.md            how to run it, for whoever gets the folder
  package.json         etoki at an exact version, and the Plugins
  .claude/skills/director/   .agents/skills/director/
  .gitignore           node_modules/, out/, .etoki/
  out/                 made by render
```

- In git: everything but `node_modules/`, `out/` and `.etoki/`. `package-lock.json` too.
- `init` takes a folder that does not exist, is empty, or holds only `.git`. Anything else is refused, and nothing is ever overwritten.
- The sample has two Beats and one `graph`, about 10 seconds, with the voice on. `--no-voice` leaves the voice out.
- `SOURCES.md` gives a file's name, not its full path, and what it was used for: paths can say more than the author wants to share.
- Above 25 MB a file is big: the size at which `render` warns about the Presentation already.

### Commands

| Command | What it does |
|---|---|
| `etoki init <folder> [--3d] [--no-voice] [--no-setup] [--packages <folder>]` | Writes the project, runs `npm install` in it, puts the Director in it, then does `setup`. Ends with the next two things to type |
| `etoki setup` | Downloads what is missing, and says what and how big: Chromium (headless only) and, in a voiced project, the voice model. Run again, it says that all is there |
| `etoki skill [--user]` | Writes the Director into the project, or for all of the user's projects. Run again after an update, it brings the copies up to date |

- `init` asks no questions, so that an assistant can run it.
- `--packages <folder>` names a folder holding the files of `npm run pack`. They are copied into `vendor/` in the project and `package.json` refers to them there (`file:vendor/…`), so the project still works when moved. Without it, and while the package is private, `init` stops and says so. Once published, the exact version from npm is the default.
- Every command that needs Chromium and does not find it says `run "npx etoki setup"`, without a stack trace.
- `check` suggests, and does not fail, when a Script, Model or Plugin points outside the project folder: it would break when moved.

### The packages

- Only what is needed is packed (`files`): `dist`, the skill, `LICENSE` and the notices.
- HeadTTS, transformers.js and ONNX Runtime's WASM (about 30 MB) are copied into `dist` by the build and become dev dependencies. npm gives a package no other way to leave out what a dependency brings. The engine's name, which is part of the voice cache's key, stays the same, so nothing cached is spoken again.
- Playwright gets an exact version, for it decides the Chromium and with it the bytes.
- `LICENSE` (Apache-2.0) is added, and a notices file for the code inside the bundles and the copied voice files. Mediabunny is MPL-2.0: its notice says where its source is.
- Goal: at most 150 MB in `node_modules` for a project without 3D, and at most 260 MB with 3D and its optional CAD packages. Chromium (282 MB) and the voice model (312 MB) come on top, once per user.

### The Director

- One source, `.claude/skills/director/`, which the build copies into the package. The copies in a project go to `.claude/skills/` (Claude Code) and `.agents/skills/`, which [Copilot](https://docs.github.com/en/copilot/concepts/agents/about-agent-skills) and, by the [`skills` tool's list](https://github.com/vercel-labs/skills), Codex, Cursor, Gemini CLI and Antigravity read. For a user: `~/.claude/skills/` and `~/.agents/skills/` (Antigravity has a user folder of its own, so there the Director comes with the project).
- It stands alone: the terms it needs are in it, not in this repo's `GLOSSARY.md`.
- With no project around, it asks for nothing but the folder name when that is unclear, and runs `etoki init`. In a project it uses that one.
- It may now also create the project, copy assets, keep `SOURCES.md`, and write Parts as code. `etoki.yaml` still belongs to the author once it exists.

### Safety

- Plugins and Parts as code run with the user's rights. When the Director writes Parts as code it says so and names the file before the first `check`.
- In a project that came from someone else, the Director reads Plugins listed by path and Parts as code before running any command that prepares them, and says what it found.
- `init` and `skill --user` list every file they write outside the current folder.

## Implementation notes

- New code: `src/project/init.ts` (what to write, pure, given the package's facts), `src/setup.ts`, with the sample in it. The CLI only parses and prints.
- `packageDir` in `src/voice/headtts.ts` finds the engine in `node_modules` today. It should look in `dist/voice/` only, so that a checkout and an install take the same path.
- `types` for Plugin authors (`import … from 'etoki'`) are not in the package today, and are not part of this PR.
- The examples stay as they are: they are part of the repo and refer to Plugins by path.
- ADR: one, for shipping the voice engine inside the package, since it departs from normal dependencies and touches [ADR 0005](../../docs/adr/0005-headtts-voice-in-the-render-browser.md).

## Testing Decisions

- **Seam A:** `init` as data: which files with which contents for which options; refusal of a folder in use; `check`'s new suggestion.
- **Seam B, `npm run test:install`:** packs both packages, runs `init --packages` in an empty folder outside the repo, with a `HOME` of its own, moves the project, and there runs `check` and a silent render. It checks the size goals and that no stack trace is shown without Chromium. The slow half (voice, 3D) is a second script that can run beside it.
- Existing hashes of videos and speech stay the same. This is the proof that shipping the voice engine changed nothing.
- **By hand:** a person who does not know Etoki makes a video from a document of theirs, and is timed. Goal: the sample video within 5 minutes of the first command on a normal connection, and no help needed.

## Not verified yet

- **macOS and Windows.** Etoki has only been run on Linux, and there is no CI. The README will say so. The code must not assume Linux (paths, `npm` on Windows), but this PR does not claim that they work.
- Assistants other than Claude Code: Copilot is installed on the author's machine and gets tried in ticket 07. The others are documented as "should work".
- Whether an assistant that reads both skill folders lists the Director twice. If it does, `.agents/skills/` is written only for the assistants that need it.

## Out of Scope

- Publishing: the npm account and name, making the repo public, the employer's permission named in PLAN.md, a release workflow. A short checklist for that day goes in `docs/publishing.md`.
- Types for Plugin authors, a Claude Code plugin marketplace, other languages, an Editor.
- New Components, chapter markers and faster rendering.
