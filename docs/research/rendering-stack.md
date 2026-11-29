# Rendering stack research

Research date: 29 November 2026. Versions, dates and licences come from the npm registry, PyPI, the GitHub REST API and the projects' own licence files and docs, all read on that date. Star counts are rounded. Items marked **Unverified** are ones I could not confirm from a primary source.

Context: the project plan is in `PLAN.md` at the repo root (CLAUDE.md says `docs/PLAN.md`, but the file is not there). The plan currently names HyperFrames + GSAP as the renderer. This note checks that choice against the hard constraints: a permissive licence, deterministic output, runs in a browser, few installs, easy to maintain.

## Summary

| Layer | Recommendation | Licence |
| --- | --- | --- |
| Scene model and layout source | Etoki's own typed scene model (readable ids) inside the YAML Script | Etoki's own |
| Graph auto-layout | `@dagrejs/dagre` by default, behind a small `Layout` interface; ELK.js as an optional plugin | MIT; ELK is EPL-2.0 |
| Drawing | Hand-written TypeScript components that output SVG from `(params, t)` | Etoki's own |
| Animation | Hand-rolled time-to-state functions plus a small easing/tween module. No GSAP in core | Etoki's own |
| Math | KaTeX for the HTML and Presentation output. For video frames, MathJax SVG output or KaTeX via `foreignObject` (prototype first). Python ManimCE as an optional clip plugin | MIT / Apache-2.0 / MIT |
| 3D (optional) | three.js | MIT |
| Video encode | Mediabunny (WebCodecs) in the page. The same page runs headless in Playwright for CI. FFmpeg is optional | MPL-2.0 (file-level) |
| Snapshots | Native SVG and PNG, plus a one-way export to `.excalidraw` (Excalidraw, primary) and `.drawio` (draw.io, secondary) | MIT / Apache-2.0 |
| Voice | Kokoro-82M ONNX "timestamped" model through transformers.js, using HeadTTS or a thin wrapper of our own. Python `kokoro` as a fallback | Apache-2.0 / MIT |
| Alignment fallback | Whisper word timestamps via transformers.js | Apache-2.0 |
| HyperFrames | Optional backend, not the core. Its frame-adapter protocol can drive Etoki's `seek(t)` | Apache-2.0 |

---

## 1. Diagram and scene formats

| Format | Licence | Latest release | Health | AI-writable | Free visual editor | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| **Excalidraw** (`@excalidraw/excalidraw`) | MIT | 0.18.1, 20 Apr 2026 (GitHub tag v0.18.1, 21 Apr) | 136k stars, pushed 28 Nov 2026; npm releases are infrequent | Yes (JSON), but verbose: about 25 fields per element plus binding bookkeeping | excalidraw.com, VS Code extension, Obsidian plugin | 31 runtime deps plus React peer deps |
| **tldraw** | Proprietary "tldraw license" | 5.6.2, 20 Nov 2026 | Very active | Yes (JSON store) | tldraw.com | **Not allowed in production without a licence key.** See below |
| **draw.io / diagrams.net** (mxGraph XML) | Apache-2.0 | v32.7.7, 25 Nov 2026 | Very active, but the project does not accept outside contributions in the usual way (**Unverified** for 2026) | Yes (XML). `mxCell id` is a free string | app.diagrams.net, desktop app, VS Code, Confluence | Draw.io publishes a style reference meant for AI-generated files |
| **maxGraph** (`@maxgraph/core`, TypeScript successor to mxGraph) | Apache-2.0 | 0.25.2, 20 Nov 2026 | Active, pre-1.0 | n/a (a library, not a format) | n/a | Could render and edit mxGraph XML in the page |
| **JSON Canvas** (Obsidian) | MIT (spec) | Spec 1.0, 11 Mar 2024 | Spec frozen; repo pushed Jul 2026 | Very easy: nodes and edges with string ids | Obsidian Canvas (free; Obsidian itself is closed source) | Too limited: text, file, link and group nodes, colour only. No shapes, styles or labels on groups beyond text |
| **D2** (`@terrastruct/d2` → `@d2lang/d2`, WASM) | MPL-2.0 | 0.2.0, 27 Nov 2026 | Repo moved to `d2lang/d2`, 26k stars, active | Excellent (concise DSL) | D2 playground (text). The visual D2 Studio is a separate commercial product (**Unverified** pricing) | Its best layout engine, TALA, is proprietary. dagre and ELK are bundled free |
| **Mermaid** | MIT | 12.4.0, 27 Nov 2026 | 91k stars, very active | Excellent | Mermaid Live (text). Mermaid Chart is the commercial visual editor | `@excalidraw/mermaid-to-excalidraw` (MIT, 3.6.0, 4 Nov 2026) converts flowcharts to Excalidraw |
| **Penpot** | MPL-2.0 | 2.19.5, 24 Nov 2026 | 63k stars, very active | Poor: the `.penpot` file is a zipped internal format, and it is not a diagram tool | Penpot (self-host or SaaS) | Can import SVG, so it can be a target for plain SVG Snapshots |
| **LikeC4** (2025–26 candidate) | MIT | active, pushed 29 Nov 2026 | 6k stars | Excellent (C4 DSL with auto-layout) | Its own preview. Not freely editable by drag-and-drop in a general tool | Good if Etoki goes C4-only. Too narrow otherwise |

### Excalidraw details

- **Element ids can be arbitrary readable strings.** `restore()` keeps `element.id` as given and only replaces an id when it is missing or duplicated (`packages/excalidraw/data/restore.ts`: `id: element.id || randomId()`). The skeleton API `convertToExcalidrawElements()` **regenerates ids by default**. Pass `{ regenerateIds: false }` to keep them (`packages/element/src/transform.ts`).
- **`exportToSvg` does not keep element ids in production.** `staticSvgScene.ts` writes `data-id` only `if (isTestEnv())`. Clip paths reuse ids internally (`sticky-note-clipPath-<id>`), but shapes carry no id. Exported SVG therefore cannot be animated or targeted by id.
- `exportToSvg` with `embedScene: true` writes the full scene JSON into the SVG `<metadata>` (marked `svg-source:excalidraw`). The SVG can then be reopened and edited in Excalidraw. This is the right one-way Snapshot target.
- The look is hand-drawn by default (roughjs). `roughness: 0` gives clean lines, but the editor still feels sketch-like. Fonts are Excalidraw's own.

### tldraw details (`LICENSE.md` on main, read 29 Nov 2026)

- Allowed: use in a "Development Environment" only. Prohibited: use in a "Production Environment" without a trial or commercial licence key.
- The SDK checks the licence key at run time, and without one the editor stops rendering in production. The licence also allows tldraw to collect usage data "for license compliance purposes". A hobby key shows a watermark.
- No price is published; you apply via sales@tldraw.com.
- **Verdict: ruled out.** It fails the "no paid licence or licence key in production" constraint. The `.tldr` format could still be written as an export target without shipping the SDK, but it has no advantage over Excalidraw.

### Answer to question 1

- **(a) Source of layout:** none of the editor formats. Each one stores *absolute* coordinates, so adding a service would mean re-laying out every file. Use Etoki's own small scene model in the YAML Script: nodes, groups, edges, ports, badges and labels with readable ids. The layout engine computes coordinates at build time. The ids drive animation cues such as `[worker:pull]`. This is the only option that re-lays out automatically and is also deterministic. Mermaid and D2 are good *syntax* references, but their output SVG is not stable or addressable enough to animate.
- **(b) One-way Snapshot export:**
  1. **Excalidraw** (primary): write `.excalidraw` JSON with our readable ids, and SVG with `embedScene: true`. MIT, editable free in a browser.
  2. **draw.io** (secondary, for teams that live in Confluence): write `.drawio` XML. mxCell ids are free strings. Draw.io's own "editable SVG/PNG" embeds the XML (per its export FAQ). Apache-2.0. Generating the XML needs no draw.io library.
  3. Plain SVG for everything else, which Penpot, Inkscape and Figma can import.
- **Manual edits flow back** as a *diff*. When a human moves a box in Excalidraw, Etoki can read the `.excalidraw` file, match elements by our ids, and write the position overrides (or new labels) back into the Script. That fits the plan's rule that the Script is the single source of truth.

---

## 2. Auto-layout in the browser

| Library | Licence | Latest | Size | Fit |
| --- | --- | --- | --- | --- |
| **@dagrejs/dagre** | MIT | 3.1.4, 24 Nov 2026 | `dagre.min.js` 49 KB (17 KB gzip), 1 dep | Layered (Sugiyama) layout with clusters. The project was revived (3.x in 2026). Good default |
| `dagre` (original) | MIT | 0.8.5, Dec 2019 | | Abandoned. Use `@dagrejs/dagre` |
| **ELK.js** (`elkjs`) | **EPL-2.0 OR GPL-3.0-or-later** | 0.12.2, 25 Nov 2026 | `elk.bundled.js` 1.65 MB (480 KB gzip), 0 deps | Best quality: ports, orthogonal edge routing, hierarchy and compound nodes, many options. GWT-compiled from Java. Deterministic for a fixed input. EPL-2.0 is weak (file-level) copyleft, so using it unmodified as a dependency is normally fine. **Flag for legal review** |
| d3-dag | MIT | 2.0.0, 23 Nov 2026 | 0.56 MB unpacked | DAG-only layouts (Sugiyama, zherebko, grid). Small, active again |
| @hpcc-js/wasm-graphviz | Apache-2.0 wrapper (Graphviz itself is EPL-1.0) | 1.30.0, 21 Oct 2026 | 2 MB | Graphviz `dot` in WASM. Mature, but EPL and a WASM blob |
| cytoscape | MIT | 3.35.0, 10 Nov 2026 | 0 deps | Graph library with layout plugins. Heavier than we need |
| @antv/layout | MIT | 2.0.0, Feb 2026 | 12 deps | Many algorithms; dependency-heavy |
| WebCola | MIT | 3.4.0, May 2019 | | Constraint layout. Stale |
| libavoid-js | **LGPL-2.1-or-later** | 0.5.0, 26 Nov 2026 | ~1 MB | Orthogonal connector routing only. Copyleft |

**Recommendation:** define an Etoki `Layout` interface: `(graph) → positioned boxes + edge polylines`. Ship dagre as the default (MIT, small). Offer ELK as an opt-in package (`@etoki/layout-elk`) for diagrams that need ports and orthogonal routing, such as the video pipeline with GPU groups. Keep a hand-written "lane/row" layout for timelines and pipelines, because a linear pipeline is easier to place exactly by hand than through a general graph layout.

---

## 3. Animation and timeline engines (deterministic seek-to-time)

| Engine | Licence | Latest | Health | Seek-to-time | Fit |
| --- | --- | --- | --- | --- | --- |
| **GSAP** | Proprietary "Standard 'No Charge' License" (not OSI) | 3.15.1, 4 Nov 2026 | Active (Webflow) | Excellent (`timeline.seek`, `progress`) | **Risky for Etoki.** See below |
| **anime.js v4** | MIT | 4.5.0, 22 Jun 2026 | 75k stars, pushed Nov 2026 | Yes (`seek()` on animations and timelines, and the engine's main loop can be driven by hand; **check the exact v4 API before relying on it**) | Good fallback if hand-rolled tweening grows too big |
| **Motion** (`motion`) | MIT (core). Motion+ is a paid add-on set | 14.14.0, 13 Nov 2026 | Very active | Playback controls expose `time`. Built on WAAPI | Fine, but aimed at UI transitions |
| **Theatre.js** | `@theatre/core` Apache-2.0; **`@theatre/studio` AGPL-3.0-only** | 0.7.2, 19 May 2024 | Dormant (last push Aug 2024) | Yes | Ruled out: dormant, and the editor is AGPL |
| **Motion Canvas** | MIT | 3.17.2, 14 Dec 2024 (v3.18.0-alpha.0 Feb 2025) | Repo pushed Jul 2026 but no stable release in nearly two years | Yes (generator-based) | **Canvas-only.** Output is not SVG or DOM, so there is no editable Snapshot and no DOM text |
| **Revideo** (fork of Motion Canvas) | MIT | `@revideo/core` 0.11.0, 10 Jul 2026 | Repo moved to `midrender/revideo` and is now "the engine behind Midrender" (a commercial product); 4k stars | Yes | Canvas-only. Renders through Node and a headless browser. The company's direction is a risk |
| **Hand-rolled `state(t)`** | Etoki's own | n/a | n/a | Perfect by construction | **Recommended** |

### GSAP licence (gsap.com/community/standard-license, effective 30 Apr 2025, last modified 30 May 2025)

- Free, including commercial use. All the former "Club" plugins are included.
- **Prohibited Uses** include "any implementation and/or use of GSAP Products in tools that allow users to build visual animations without code" that compete with Webflow. "Competitive Products" are defined as any tool "that enables users to create, edit, or manage animations through a visual interface".
- Webflow may change the terms by posting new ones.
- **Why this matters for Etoki:** the glossary defines an **Editor** where users adjust a Script "by direct manipulation". That is arguably an animation-editing visual interface. An MIT or Apache framework with a hard GSAP dependency would also pass a non-OSI licence on to every user. Keep GSAP out of core. At most, support it in an optional adapter for user-authored HTML scenes.

### Recommendation

Each component is a pure function `render(params, t) → SVG`, built on a ~300-line in-house module: easing curves, `tween(a, b, t0, t1, ease)`, `stagger`, path morphing for simple cases, and a cue-resolved timeline. This is deterministic by construction (no wall clock, no `requestAnimationFrame` state), works the same in video, Presentation and Snapshot, and has no licence risk. It also matches the plan's statement that "each component draws only from its parameters and the time position". Add anime.js v4 (MIT) only if path morphing or text splitting grows past what is sensible to write ourselves.

---

## 4. Manim-style math in the browser, and 3D

| Option | Licence | Latest | Health | Notes |
| --- | --- | --- | --- | --- |
| **manim-web** (maloyan/manim-web) | MIT | 0.42.0, 15 Nov 2026 (first published Feb 2026; 70 versions) | 530 stars, one main maintainer, CI and codecov | TypeScript port of the Manim API. Claims 429/429 "feasible" ManimCE 0.22 symbols. Renders to `<canvas>` through three.js. **Heavy**: 16 deps (three, MathJax, KaTeX, jsPDF, lottie-web, gif.js, the deprecated mp4-muxer and webm-muxer, and more) and 23 MB unpacked. Worth a spike, or worth borrowing ideas from; risky as a core dependency |
| **Mafs** | MIT | 0.21.0, 20 Oct 2024 | 3.5k stars, repo pushed Nov 2026, no release in two years | React components for interactive 2D plots, SVG output. Needs React. Good design reference |
| **JSXGraph** | MIT OR LGPL-3.0-or-later (npm). The GitHub API reports LGPL-3.0 | 1.14.3, 6 Nov 2026 | Active, long-lived | Interactive geometry and plotting, SVG or canvas output. Large API; animations are not seek-driven out of the box (**Unverified** in detail) |
| **D3** (modules) | ISC | 7.9.2, 3 Nov 2026 | Active | Use `d3-scale`, `d3-shape`, `d3-axis` and `d3-interpolate` as pure maths. These are tiny, and the time-driving stays ours |
| **KaTeX** | MIT | 0.19.1, 23 Oct 2026 | Active | HTML/CSS output only. Fine for the DOM Presentation. For in-browser frame capture it needs `foreignObject` (see section 5) |
| MathJax 4 (`@mathjax/src`) | Apache-2.0 | (version not checked) | Active | Can output **pure SVG paths**, which is the safest way to get equations into SVG frames and editable Snapshots |
| **three.js** | MIT | 0.187.0, 30 Oct 2026 | Very active | Optional 3D, drawn into the same canvas per frame. Deterministic if driven by `t` |

**Python Manim as an optional clip generator:**

- ManimCE (`manim` 0.22.1, 27 Oct 2026, MIT, 43k stars, very active) is the community edition. 3b1b's `manimgl` (1.7.2, Dec 2024 on PyPI, MIT, 97k stars) is the author's personal tool with less stable APIs. Choose ManimCE.
- Installing ManimCE pulls in Cairo, Pango, moderngl, scipy and PyAV (ffmpeg libraries come bundled through `av`). LaTeX is optional (Typst is an extra).
- It is sensible **only as an optional plugin**: `etoki manim scene.py` renders a transparent clip that a Beat places by cue. It breaks the "TypeScript single runtime" goal, and its clips are not editable Snapshots. Do not make it part of the default path.

**Recommendation:** build a small set of Manim-*inspired* primitives ourselves on SVG: axes, function plots, a `write`/`create` stroke reveal, `transform` between matched shapes, and highlight boxes. Use D3 maths modules and MathJax SVG. Run a time-boxed spike on manim-web before deciding, to see whether it can be loaded lazily as an optional "math clip" component.

---

## 5. Video export

### In the browser: WebCodecs plus a muxer

| Library | Licence | Latest | Status |
| --- | --- | --- | --- |
| **Mediabunny** | **MPL-2.0** (the site says "free to use for any purpose, including closed-source commercial use") | 1.66.5, 26 Nov 2026 | Very active, 7.6k stars, 2 type-only deps. Writing MP4 is about 17 KB gzip and WebM about 11 KB (per mediabunny.dev). It has `CanvasSource` and audio sources |
| mp4-muxer | MIT | 5.2.2, Jul 2025 | **Deprecated** in favour of Mediabunny (npm `deprecated` field) |
| webm-muxer | MIT | 5.1.4, Jul 2025 | Deprecated in favour of Mediabunny (same author) |
| @ffmpeg/ffmpeg (ffmpeg.wasm) | MIT wrapper; the FFmpeg core is LGPL/GPL depending on the build | 0.12.15, Jan 2025 | Slow and large. Not needed |

MPL-2.0 is file-level copyleft. Using Mediabunny unmodified as a dependency puts no obligations on Etoki's own code. Changes to Mediabunny's own files would have to be shared. **Flag for legal review**, but it is generally considered permissive enough for company use.

**Caveats:**

- *Getting frames into a canvas* is the hard part, not encoding. A pure-SVG scene can be serialised, loaded as an `Image` and drawn with `drawImage`. That is reliable when fonts are embedded and there are no external resources. HTML content (KaTeX, code blocks with CSS) needs `<foreignObject>`, which varies by browser and can taint the canvas (**Unverified** per browser in 2026). So render equations and code as SVG text or paths in video frames. A proposed "HTML-in-canvas" API exists in Chromium but is not something to depend on (**Unverified** status).
- *Determinism:* the rendered frames are deterministic. Encoded bytes may differ between machines and hardware encoders. Test for identical frames (by hashing raw frames), not identical files.
- *Codec support* differs by browser and OS. H.264 encoding in Firefox on Linux, for example, is not guaranteed (**Unverified**). Fall back to VP9 or AV1 in WebM, or to the headless path.
- *Audio:* mix narration with `OfflineAudioContext` (deterministic) and encode AAC or Opus through Mediabunny.

### Headless capture

- **Playwright** 1.65.1 (13 Nov 2026, Apache-2.0) or **Puppeteer** 25.19.0 (25 Nov 2026, Apache-2.0) both download Chromium automatically.
- **Recommended CI path:** run the *same* Etoki page in headless Chromium and let it encode with Mediabunny inside the page. The CI path then needs no FFmpeg, and CI and the browser share one code path. Keep a "screenshot each frame and pipe to FFmpeg" mode as a fallback for ProRes 4444, HLS or GIF, which WebCodecs does not cover.

### HyperFrames (HeyGen)

- **Licence:** Apache-2.0 (repo LICENSE). **Repo:** `heygen-com/hyperframes`, about 92k stars, 8.3k commits. The npm package was first published 23 Mar 2026 and the latest is **0.9.106 (29 Nov 2026)**: about 690 versions in 8 months, often several a day. That is very high churn, and the plan already found its docs out of step with version 0.9.10.
- **How it works:** a composition exposes `window.__hf` with a duration and a `seek` function. The engine (`@hyperframes/engine`, Puppeteer + FFmpeg) seeks each frame in headless Chrome and captures it. It uses BeginFrame capture where possible and falls back to screenshots, with a virtual-time shim for `requestAnimationFrame`. Adapters exist for GSAP, CSS, WAAPI, Lottie, three.js and anime.js, plus a custom one. The docs call the adapter API "v0" (experimental), and they recommend Docker when exact reproducibility matters, because fonts and Chrome versions differ between machines.
- **Requirements:** Node 22+, FFmpeg, and a Chromium download.
- **Telemetry:** on by default outside CI (per the plan; the CLI docs page is where this is defined). Disable it with `HYPERFRAMES_NO_TELEMETRY=1`, `DO_NOT_TRACK=1`, or `npx hyperframes telemetry disable` (which persists to `~/.hyperframes/config.json`). Feedback goes through an "anonymous PostHog pipeline" per the docs. The Studio feedback bar is controlled separately (`VITE_HYPERFRAMES_NO_FEEDBACK=1`).
- **Product direction:** the repo now calls itself an "Open-source AI video editor". It has a Studio app with a $25/month Pro plan for AI models, cloud render, sharing with `auth login`, and AWS Lambda. Local CLI rendering stays free.
- **Fit:** useful, and its seek protocol is the same idea Etoki needs. But as a *core* dependency it brings 18 runtime deps, FFmpeg, Puppeteer, telemetry, high churn and a GSAP-centred authoring style. **Recommendation:** make Etoki's renderer expose `seek(t)` itself, and offer HyperFrames as an optional export backend through its custom frame adapter. Etoki then works without it, and the plan's HyperFrames workflows stay available.

---

## 6. Local TTS with word timestamps

| Option | Licence | Latest | Word timestamps | Runtime |
| --- | --- | --- | --- | --- |
| **Kokoro, Python** (`kokoro`) | Apache-2.0 (code and weights) | 0.9.4, 5 Apr 2025 (repo last pushed Aug 2025) | **Yes, for English** (`lang_code` `a`/`b`). `KPipeline.join_timestamps()` sets `token.start_ts` and `token.end_ts` from the model's predicted durations (`pipeline.py`) | Python + torch. `misaki[en]` G2P uses **espeak-ng (GPL-3.0)** as a fallback for out-of-dictionary words, through `espeakng-loader` |
| **kokoro-js** | Apache-2.0 | **1.2.1, 3 May 2025** (no release since) | **No.** Checked in the 1.2.1 type declarations: `generate()` returns only `RawAudio`, and `stream()` yields `{text, phonemes, audio}` | Browser (wasm or WebGPU) and Node (cpu) through transformers.js 3.x. Depends on `phonemizer` (npm, Apache-2.0 wrapper around **eSpeak NG, which is GPL-3.0**; check what is bundled before shipping) |
| **Kokoro-82M-v1.0-ONNX-timestamped** (onnx-community, Hugging Face) | Apache-2.0 | n/a | The model returns durations. The model card does not document this; HeadTTS uses it | ONNX through transformers.js |
| **HeadTTS** (met4citizen) | MIT | npm 1.x (CDN examples use 1.4) | **Yes:** `wtimes`/`wdurations` (word start times and durations) plus visemes | Browser (WebGPU or wasm) and a Node server. Uses its own CMU-dictionary phonemizer ("doesn't use eSpeak or any other GPL-licensed module"). English focus. Small project (186 stars), but active (pushed 28 Nov 2026) |
| Kokoro-FastAPI | Apache-2.0 | active | Yes (`/dev/captioned_speech`) | Docker/Python server. Heavier |
| kokoro-onnx (thewh1teagle) | MIT | active (Sep 2026) | **Unverified** | Python + onnxruntime |
| **Piper** | `rhasspy/piper` MIT but **archived**. Successor `OHF-Voice/piper1-gpl` is **GPL-3.0** | piper1-gpl pushed Nov 2026 | **Unverified** (phoneme alignment may exist) | Voices have their own licences. Ruled out because of the GPL |
| KittenTTS | Apache-2.0 | pushed Nov 2026 | **Unverified** | Python, CPU. Very small model; quality not checked |

**Forced alignment and recognition fallbacks:**

- Whisper through transformers.js with `return_timestamps: "word"` (cross-attention + DTW). It needs a `*_timestamped` ONNX checkpoint. There are known problems with chunked long audio and, historically, WebGPU. Test the version you pick.
- whisper.cpp (MIT) as a native fallback.
- WhisperX (BSD-2-Clause, active): Python, wav2vec2 alignment. The licences of the alignment models vary; Meta's MMS weights, for example, are CC-BY-NC.

Because Etoki already *knows the text*, real forced alignment is better than speech recognition, but Kokoro's own durations make it unnecessary for English.

**Recommendation:** a `Voice` interface with one first implementation: Kokoro-82M ONNX-timestamped through transformers.js. Use HeadTTS directly, or copy its approach (MIT) into a thin `@etoki/voice-kokoro`. It runs in the browser and Node, gives word timings, and has no GPL phonemizer. Cache the audio and timings by hash of (text, voice, speed, model version). Fallbacks: Python `kokoro` (it has timestamps, but watch the espeak-ng GPL fallback), then Whisper word timestamps. Never use a cloud TTS (CLAUDE.md).

---

## 7. Overall recommended stack

TypeScript in the browser is the single runtime. Headless Chromium through Playwright is used only to run the same page in CI.

```
YAML Script ──parse/validate──▶ Scene model (readable ids)
                                     │
             Voice (Kokoro ONNX, cached) ──▶ word timings ──▶ Timing compiler (cue → t)
                                     │
                     Layout (dagre | ELK plugin | lanes)
                                     │
             Components: render(params, t) → SVG   (own code; d3-scale/shape, MathJax SVG)
                │                 │                        │
        Presentation       Video: SVG→canvas→       Snapshots: SVG/PNG +
        (DOM, Beat steps)  Mediabunny (MP4/WebM)    .excalidraw + .drawio (one-way)
                           [optional: HyperFrames adapter, FFmpeg, ManimCE clips]
```

**Runtime dependencies of the core:** `yaml` (ISC), `@dagrejs/dagre` (MIT), `d3-scale`/`d3-shape`/`d3-interpolate` (ISC), MathJax or KaTeX, `mediabunny` (MPL-2.0), and `@huggingface/transformers` (Apache-2.0) with the Kokoro model. That is everything; there is no React, GSAP or FFmpeg.

**Built from scratch,** because a library would be heavier than the code it saves:

- the tween, easing and timeline module
- the components
- the timing compiler
- the Excalidraw and draw.io writers (plain JSON or XML; there is no need to bundle the 31-dependency Excalidraw package just to *write* files)
- the lane and pipeline layout
- the `seek(t)` frame loop

### Open questions and uncertainties

1. Getting HTML (KaTeX, styled code) into a WebCodecs canvas without `foreignObject` problems. This needs a spike on Chrome, Firefox and Safari. Fallback: everything as SVG paths and text.
2. HeadTTS word-timing accuracy, and whether the timestamped ONNX model's output can be relied on with transformers.js 4.x. HeadTTS is a small project, so be ready to vendor its approach.
3. EPL-2.0 (ELK) and MPL-2.0 (Mediabunny, D2) need a quick legal check with the employer. GSAP's "competes with Webflow" clause and tldraw's production licence key are the two hard blockers found.
4. The exact anime.js v4 and Motion seek APIs were not verified in code. They only matter if the hand-rolled tween module is dropped.
5. Whether draw.io's own SVG export keeps cell ids was not confirmed. It does not matter for Etoki, because we write `.drawio` XML ourselves.
6. CLAUDE.md points to `docs/PLAN.md`, but the plan lives at `/PLAN.md`.

## Sources

- npm registry metadata (`registry.npmjs.org/<pkg>`) for every package version, date, licence and dependency list above; PyPI JSON for `kokoro`, `misaki`, `manim` and `manimgl`; GitHub REST API for repo licences, stars, push dates and releases.
- Excalidraw source: [staticSvgScene.ts](https://github.com/excalidraw/excalidraw/blob/master/packages/excalidraw/renderer/staticSvgScene.ts), [restore.ts](https://github.com/excalidraw/excalidraw/blob/master/packages/excalidraw/data/restore.ts), [transform.ts](https://github.com/excalidraw/excalidraw/blob/master/packages/element/src/transform.ts), [export.ts](https://github.com/excalidraw/excalidraw/blob/master/packages/excalidraw/scene/export.ts)
- [tldraw LICENSE.md](https://github.com/tldraw/tldraw/blob/main/LICENSE.md), [tldraw license key docs](https://tldraw.dev/sdk-features/license-key)
- [GSAP Standard License](https://gsap.com/community/standard-license/), [Webflow: GSAP becomes free](https://webflow.com/blog/gsap-becomes-free)
- [HyperFrames repo](https://github.com/heygen-com/hyperframes), [Determinism](https://hyperframes.heygen.com/concepts/determinism), [Frame adapters](https://hyperframes.heygen.com/concepts/frame-adapters), [Feedback / telemetry guide](https://hyperframes.heygen.com/guides/feedback)
- [JSON Canvas spec 1.0](https://github.com/obsidianmd/jsoncanvas/blob/main/spec/1.0.md), [D2.js README](https://github.com/d2lang/d2/tree/master/d2js/js), [draw.io SVG export FAQ](https://drawio.com/doc/faq/export-to-svg), [draw.io style reference for AI](https://www.drawio.com/doc/faq/drawio-style-reference)
- [ELK.js LICENSE](https://github.com/kieler/elkjs/blob/master/LICENSE.md), [dagre](https://github.com/dagrejs/dagre)
- [Mediabunny](https://mediabunny.dev/), [mp4-muxer deprecation](https://github.com/Vanilagy/mp4-muxer)
- [manim-web](https://github.com/maloyan/manim-web), [ManimCE](https://github.com/ManimCommunity/manim), [Revideo](https://github.com/midrender/revideo)
- [Kokoro (Python) pipeline.py](https://github.com/hexgrad/kokoro/blob/main/kokoro/pipeline.py), kokoro-js 1.2.1 tarball (`types/kokoro.d.ts`), [HeadTTS](https://github.com/met4citizen/HeadTTS), [Kokoro ONNX timestamped](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped), [transformers.js ASR pipeline source](https://app.unpkg.com/@huggingface/transformers@4.2.0/files/src/pipelines/automatic-speech-recognition.js)
