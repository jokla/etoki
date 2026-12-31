# Etoki: explainer videos as code, directed with AI

Plan as of 29 November 2026. Terms are defined in [GLOSSARY.md](GLOSSARY.md); decisions and their reasons are in [docs/adr](docs/adr); library research is in [docs/research/rendering-stack.md](docs/research/rendering-stack.md).

**Etoki** (絵解き, "explaining pictures") was the medieval Japanese practice of a narrator talking an audience through an illustrated scroll.

## What it is for

Nobody reads technical documentation. Etoki turns anything worth explaining (code, Markdown, docs, a workflow, a config) into a short, clear, pausable explainer, made from one deterministic **Script**. The user acts as a movie director: the **Director** (an AI skill) drafts the Script, renders it, checks its own output, and revises it with the user.

Etoki is also an open-source portfolio project, so the engineering quality of the framework matters as much as the videos.

## What you get at the end

From one Script, `etoki render` writes plain files that the user publishes however they like:

| Output | Use |
| --- | --- |
| Video (MP4, WebM) | Next to a doc page; self-serve viewing |
| One clip per Chapter, plus a poster image | Dropped into PowerPoint slides to talk over |
| HTML Presentation | Presenting live, stepping Beat by Beat with the arrow keys |
| Snapshots (SVG, PNG, `.excalidraw`, later `.drawio`) | Stills for Markdown, PDFs and slides; the Excalidraw file stays editable |
| Subtitles (`.vtt`) | Captions outside the video |

Captions and voice are build switches, so one Script gives a silent, a captioned and a narrated version. Captions sit in a reserved band at the bottom; Components lay out only above it. Default: 1920×1080 at 30 fps.

Every Beat ends on a settled, complete frame. That one rule gives pause points in the video, slide boundaries (Chapters) and Snapshots.

## How it works

```
Source material ──> Director (AI skill) ──> Script + Models
                                                 │
            Plugins (Models, Components, notes) ─┤
                                                 v
                       Etoki engine: layout ─> Components (params + time -> SVG)
                                                 │
            Cue timing: reading-speed estimate, later voice word timings
                                                 │
                                                 v
          video · Chapter clips · Presentation · Snapshots · .vtt
```

- **Script** (YAML with a JSON Schema): Chapters of Beats; each Beat has narration with inline Cues, e.g. `Frame zero goes to the {detector|pulse} detector`. Cues fire on their word, with an optional offset such as `+0.3s`. Code never lives in Scripts.
- **Models**: data about the subject (services, connections, rates, schedules, or a product in 3D), separate from Scripts so many Scripts can reuse them.
- **Components**: pure functions of parameters and time that return SVG. Everything is SVG, including equations (MathJax) and code, with one exception: a picture layer, which Footage and 3D fill with pixels. See [ADR 0002](docs/adr/0002-in-browser-svg-rendering.md) and [ADR 0006](docs/adr/0006-picture-layer-for-pixels.md).
- **Layout**: Etoki's own scene model, laid out automatically (dagre, plus lane layouts for pipelines and timelines). Excalidraw and draw.io are export targets only. See [ADR 0001](docs/adr/0001-own-scene-model-excalidraw-export-only.md).
- **Rendering**: in the browser; frames encoded in the page with Mediabunny. Playwright runs the same page headless for the CLI. No GSAP, no HyperFrames in the core.
- **Runtime**: TypeScript only. Python tools (ManimCE, data crunching) are optional generators whose output Etoki imports. See [ADR 0003](docs/adr/0003-typescript-single-runtime.md).
- **Voice**: local only (Kokoro), never a cloud service. The [voice-engine spike](docs/research/voice-engine-spike.md) compared HeadTTS on Kokoro ONNX in the browser with Python `kokoro` on word-timing accuracy and licence, and chose HeadTTS in the render Chromium. See [ADR 0005](docs/adr/0005-headtts-voice-in-the-render-browser.md).

## What Etoki ships

1. **CLI**: `etoki render`, `etoki snapshot`, `etoki preview`, `etoki check` (schema, reference, layout, and settled-frame readability checks explained clearly enough for the Director to fix them; see [ADR 0013](docs/adr/0013-settled-frame-readability-checks.md)), `etoki schema`, `etoki notes`, `etoki parts` (a sheet of what is in a Model), `etoki styles`, `etoki icons`, `etoki init`, `etoki setup` and `etoki skill` (a new project, its downloads, and the Director).
2. **Core Components**: graph diagram and lanes/pipeline (moving between Versions, such as before and after; see [ADR 0016](docs/adr/0016-clearing-the-stage-and-diagram-versions.md)), infographic (steps, cards, list, figures that count, comparison, switches), timeline (Gantt with a moving "now" line), chart (bars, gauges and lines, drawn to scale with code of our own; see [ADR 0015](docs/adr/0015-charts-counters-and-versions.md)), equation, code block, callout, Footage. 2D math animation in the Manim spirit. 3D (three.js) is a Plugin, `plugins/3d`. One picture gives way to the next in a crossfade or a cut (`{all hide}`).
3. **Styles and Icons**: nine Styles, each a material (code) and a look (data); a project names one, or changes one in a style file of its own. Components say what things are and the engine draws them in the Style. See [ADR 0009](docs/adr/0009-styles-applied-by-the-engine.md) and [ADR 0010](docs/adr/0010-icon-names-are-etokis-own.md).
4. **Bed and Sound effects**, off unless a project asks for them: music composed from a Score and short sounds on Cues, all made on the user's machine and the same every time. See [ADR 0018](docs/adr/0018-a-bed-is-composed-from-a-score.md) and [ADR 0019](docs/adr/0019-where-recorded-sounds-come-from.md).
5. **Editor** (browser): previews Beat by Beat; in v1 you drag a Cue or change a Beat's hold time and the change is written back into the Script. Pinning node positions comes later.
6. **Director**: a Claude Code skill in the repo. It reads any source material, drafts Scripts and Models, renders Snapshots of each Beat to inspect them itself, then reviews with the user.

Principle: every feature is judged first by "can the Director use it reliably?", then by human ergonomics.

## Plugins

Domain-specific Models, Components and simulators live in **Plugins**, outside this repo ([ADR 0004](docs/adr/0004-plugins-outside-core.md)). Generic official ones may live in it under `plugins/`, outside the core; the first is `plugins/3d`, for Assemblies, the second `plugins/flow`, for work that queues, jams and drains, the third `plugins/fun`, for applause and other fun Sound effects. A Plugin is a folder with a manifest, referenced from a project's `etoki.yaml` by local path, git URL or npm name, so it can stay private. Every Plugin ships Director notes: a short Markdown guide telling the AI what it is for and how to use it. A community repo for sharing Plugins may come later.

## A user's project

```
etoki.yaml        # plugins, theme, output settings
scripts/*.yaml    # each Script names the Models it uses
models/*.yaml
styles/*.yaml     # a Style of its own, if it has one
icons/*.svg       # icons of its own
music/*.yaml      # Scores of its own
assets/           # videos and CAD files that Scripts show
SOURCES.md        # what the explainers were made from
package.json      # Etoki at a fixed version, and Plugins
out/              # everything rendered, one folder per Script
```

`etoki init` creates it, and it works wherever it is moved. It can live in a docs repo or its own repo. Etoki doesn't assume MkDocs, Docusaurus or any docs site. CI is optional: the same CLI in a pipeline can re-render videos when a doc changes in a pull request (one example workflow in the README).

## Milestones

1. **Month one: a frame-scheduling explainer, captioned.** Rebuild the reference pipeline-and-scheduler animation with **generic, made-up names**: a camera source, a frame router with a scheduler, three AI models at different rates on one GPU, a compositor and a display sink. Show the end-to-end latency and an animated 100 ms schedule cycle. It is built from a Pipeline Model in an example Plugin with a small deterministic scheduler simulator, so adding a service or changing a rate re-renders everything. Deliver it as a video, Chapter clips, a Presentation, and SVG plus `.excalidraw` Snapshots, drafted by the Director from a short prompt plus the config.
2. **Voice:** done after the voice-engine spike. The frame-scheduling example is narrated with the local Kokoro voice (`voice` in `etoki.yaml`): speech sets Beat length, word timings replace the reading-speed estimate, Cues follow, and the video, Chapter clips and Presentation carry the audio. The voice cache in `.etoki/` is git-ignored; committing it is optional.
3. **Two more explainers on different topics:** an AI processing pipeline, and a ticket workflow (states and transitions).
4. **Extract and polish:** move what the three have in common into the core, finish the Editor, write the docs, publish.

## Before you start

- [ ] Get written permission from your employer before open-sourcing anything built for work; keep internal docs, names and Models out of this repo.
- [ ] Ask about MPL-2.0 (Mediabunny) and, if ever enabled, EPL-2.0 (ELK.js).
- [ ] Check that `github.com/etoki` is free, or publish under your own account.
- [ ] Reserve the `etoki` npm name with a placeholder package (it was free on 29 November 2026).

## Risks

- ~~Rasterising SVG into video frames deterministically~~: resolved by the [spike](docs/research/svg-video-spike.md); exports come from a pinned headless Chromium, about 4× faster than real time at 1080p.
- ~~Accuracy of local word timings~~: resolved by the [voice spike](docs/research/voice-engine-spike.md); HeadTTS starts 82% of words within 2 frames of the audio as reported, and both engines manage more than 90% once their constant offset is removed.
- Designing the Script format before making real videos: let the month-one video shape it.
