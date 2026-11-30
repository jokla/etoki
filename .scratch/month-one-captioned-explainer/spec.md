Status: resolved

# Spec: month one — a captioned explainer, end to end

Covers milestone 1 of the plan: Etoki renders the frame-scheduling example (generic names) from a Script and a Model into every output, with captions and no voice, and the Director can drive it. Later milestones (voice, two more explainers, Editor write-back, extraction and polish) get their own specs.

## Problem Statement

Engineers write technical documentation that nobody reads. Concepts like a scheduler sharing one GPU between AI models, a service architecture or a ticket workflow are far easier to grasp as a short animation that someone talks you through, but making such animations by hand is slow, the result goes stale as soon as the system changes, and it is locked into one format: a video can't be dropped into a doc as an editable diagram, a slide deck can't be posted next to a README, and a hand-made animation can't be regenerated when a service is added.

The author also wants AI to do most of the work, but today an AI can only produce one-off animation code that a person can't review, reproduce or tweak reliably.

## Solution

The author describes the explainer in a **Script**: Chapters of Beats, each Beat a stretch of narration with inline Cues, about one or more **Models** that describe the subject as data. Etoki turns that into a captioned video, one clip per Chapter for PowerPoint, an HTML Presentation for live talks, Snapshots of chosen Beats (SVG, PNG and an editable Excalidraw file) and subtitles. The same Script always produces the same files.

Visuals come from **Components** that draw from parameters and time; domain-specific Model types and Components come from **Plugins** that live outside Etoki and can stay private. Changing the Model (adding a service, changing a rate) and re-rendering updates every output.

The **Director**, an AI skill, reads whatever source material the author gives it, writes the Model and Script, checks them with Etoki, looks at rendered Snapshots itself and revises with the author until it's right.

The month-one proof: the pipeline-and-scheduler explainer (camera, frame router with a scheduler, three AI models sharing one GPU, compositor, display; end-to-end latency; an animated 100 ms schedule cycle), built from a Pipeline Model in an example Plugin.

## User Stories

### Writing a Script

1. As an explainer author, I want to write an explainer as a plain YAML Script, so that it lives in git next to my docs and diffs cleanly.
2. As an explainer author, I want to split a Script into Chapters of Beats, so that the story has one idea per Beat and one slide per Chapter.
3. As an explainer author, I want to put Cues inline in the narration, such as "frames go to the {detector pulse} detector", so that each animation is tied to the word that explains it.
4. As an explainer author, I want a Cue to fire on the word after it, so that I can rewrite the sentence around it without retiming anything.
5. As an explainer author, I want to nudge a Cue with an offset such as `+0.3s`, so that I can fine-tune timing without moving words.
6. As an explainer author, I want each Beat to hold its settled frame for a while after the narration, so that viewers have time to take it in.
7. As an explainer author, I want to set a default hold for the whole Script and override it per Beat, so that pacing is consistent but adjustable.
8. As an explainer author, I want to give a Beat a fixed duration and no narration, so that I can include purely visual moments.
9. As an explainer author, I want to set the reading speed, so that the captioned version is paced for my audience.
10. As an explainer author, I want to mark a Beat's settled frame as a Snapshot, by default named after the Beat or with a name I choose, so that I get stills for my docs from the same source.
11. As an explainer author, I want to declare which Components are on the stage and which Model each one draws, so that the Script tells a story about my system rather than drawing it.
12. As an explainer author, I want to refer to things by readable ids from my Model (like `detector` or `gpu`), so that Cues read naturally.
13. As an explainer author, I want elements to start hidden and appear when a Cue reveals them, so that the picture builds up as the narration explains it.
14. As an explainer author, I want the stage to carry its state from one Beat to the next, so that the video is one continuous story.

### Models and Plugins

15. As an explainer author, I want to describe my pipeline as a Model (stages, rates, latencies, which run on the GPU, connections, the schedule), so that the pictures are computed from facts rather than drawn by hand.
16. As an explainer author, I want to add a stage or change a rate in the Model and re-render, so that every output updates without touching the Script.
17. As an explainer author, I want derived numbers such as end-to-end latency computed from the Model, so that they can't drift from the diagram.
18. As an explainer author, I want the schedule timeline simulated from the Model's periods, offsets and latencies, so that a config mistake such as a GPU overlap or a skipped frame is visible.
19. As an explainer author, I want one Model to be used by several Scripts, so that a latency explainer and a scheduling explainer share the same facts.
20. As a Plugin author, I want to package Model types and Components as a Plugin in my own folder or package, so that I can keep company-specific ones private.
21. As a Plugin author, I want to reference my Plugin from a project by local path or anything npm can install (including a git URL), so that I don't have to publish it.
22. As a Plugin author, I want to write my Plugin in TypeScript without a build step of my own, so that making one is quick.
23. As a Plugin author, I want my Plugin's Model types validated by a schema I provide, so that authors and the Director get clear errors.
24. As a Plugin author, I want to declare which Cue actions my Components support, so that unsupported Cues are caught before rendering.
25. As a Plugin author, I want to ship Director notes with my Plugin, so that the AI knows what it is for and how to use it.
26. As a Plugin author, I want the pipeline example Plugin to copy from, so that I can see a complete Model, simulator and Component set.

### Checking

27. As an explainer author, I want `etoki check` to list every problem in my project at once, each with where it is and how to fix it, so that I fix them in one pass.
28. As an explainer author, I want a Cue that names an element that doesn't exist to fail the check, so that renaming something in the Model can't silently break the video.
29. As an explainer author, I want a Cue whose action the target doesn't support to fail the check, so that typos don't render as nothing.
30. As an explainer author, I want a target id that matches elements in two Components to fail the check and ask me to qualify it, so that a Cue never hits the wrong thing.
31. As an explainer author, I want a Cue pushed outside its Beat by its offset to fail the check, so that timing stays inside the story structure.
32. As an explainer author, I want unknown fields rejected, so that a typo like `sya:` doesn't get silently ignored.
33. As an explainer author, I want content that would fall into the caption band flagged, so that captions never cover the animation.

### Outputs

34. As an explainer author, I want one command to render every output into one folder per Script, so that publishing is just copying files.
35. As a doc reader, I want a captioned MP4 next to the doc, so that I understand the concept without reading the whole page.
36. As a doc reader, I want each Beat to end on a complete, readable frame, so that pausing anywhere near a Beat end shows something that makes sense.
37. As a doc reader, I want captions in a reserved band at the bottom, so that they never hide the diagram.
38. As a doc reader, I want a `.vtt` subtitle file as well, so that players and accessibility tools can show captions their own way.
39. As a presenter using PowerPoint, I want one clip per Chapter plus a poster image of its finished picture (the settled frame of its last Beat), so that I can put one Chapter on each slide and talk over it.
40. As a presenter, I want each Chapter clip to end on its settled frame, so that the slide holds the finished picture while I talk.
41. As a presenter, I want a self-contained HTML Presentation, so that I can present from any modern browser, offline, with nothing installed.
42. As a presenter, I want to step through the Presentation Beat by Beat with the arrow keys, playing each Beat's animation and then holding, so that I control the pace while talking.
43. As a presenter, I want to step back to the previous Beat's settled frame instantly, so that I can revisit a point when someone asks.
44. As a presenter, I want to jump to a Chapter, so that I can skip around during Q&A.
45. As a presenter, I want to see the Beat's narration as speaker notes in the Presentation, so that the Script becomes my notes.
46. As a presenter, I want to toggle captions in the Presentation, so that I can use it both for talking and for silent viewing.
47. As a doc author, I want Snapshots as SVG and PNG, so that I can put them in GitHub Markdown, PDFs and slides.
48. As a doc author, I want Snapshots as `.excalidraw` files with the same readable ids, so that I can open and hand-edit a still in Excalidraw.
49. As a doc author, I want `etoki snapshot` to export only the Snapshots, quickly, so that I can refresh doc images without rendering video.
50. As an explainer author, I want to render a captioned or a silent version with a switch, so that one Script gives both.
51. As an explainer author, I want two renders of the same project to produce byte-identical files, so that CI and reviewers can tell when a video really changed.
52. As an explainer author, I want rendering to run locally with only Node and Etoki's pinned browser, so that nothing about my internal docs leaves my machine.
53. As an explainer author, I want rendering to run faster than real time at 1080p, so that iterating is quick.
54. As an explainer author, I want a `timeline.json` with every Beat, word and Cue time, so that other tools (and the Director) can reason about timing.

### Preview

55. As an explainer author, I want `etoki preview` to open the Presentation from a local server and reload when I save the Script or Model, so that I see changes in seconds.
56. As an explainer author, I want the preview to show which Beat and Cue I'm on, so that I can find the line to edit.

### Director

57. As an explainer author, I want to ask the Director to make an explainer from code, Markdown or any document it can read, so that I direct instead of draw.
58. As an explainer author, I want the Director to propose the Chapters and Beats before writing everything, so that I can steer the story early.
59. As an explainer author, I want the Director to write the Model and Script in Etoki's format and run `etoki check` until it passes, so that what it hands me is valid.
60. As an explainer author, I want the Director to render Snapshots of each Beat and look at them itself before showing me, so that obvious layout mistakes are fixed without me.
61. As an explainer author, I want to ask the Director for changes in plain words ("make the detector light up later", "add a Beat about the idle slot"), so that it edits the Script for me.
62. As an explainer author, I want the Director to use my Plugins' Director notes, so that it uses my Model types correctly.
63. As an explainer author, I want the Director to keep all edits in the Script and Model, never in rendered files, so that the next render doesn't overwrite anything.
64. As an explainer author, I want the Director to tell me which outputs it produced and where, so that I can review them.

### Looks

65. As a viewer, I want a clean technical look (straight lines, one sans-serif font, a restrained palette), so that the explainer reads well in company docs.
66. As an explainer author, I want to change theme colours and font in the project settings, so that explainers match my team's style.
67. As a viewer, I want animations to ease in and out smoothly, so that motion is easy to follow.

## Implementation Decisions

### Architecture (from the ADRs)

- Etoki owns its scene model; Excalidraw is a one-way export target (ADR 0001).
- Everything is drawn as SVG and rendered in a browser; no GSAP and no HyperFrames in the core; video is encoded in the page with Mediabunny (ADR 0002). The spike confirmed headless Chromium encodes H.264 at about 4× real time for 1080p with pixel- and byte-identical output once the MP4 creation time is pinned.
- TypeScript is the only runtime; the published CLI is bundled with esbuild so it runs on any Node 22+ without TypeScript stripping (ADR 0003).
- Domain Model types and Components come from Plugins outside the core; the pipeline Plugin is an example, not part of the core (ADR 0004).

### Modules

- **Project loader**: reads the project settings file (Plugins, theme, output settings), resolves and loads Plugins, loads Models and validates each against its Plugin's schema. Every problem is collected and reported together, each with its location, in the style of the existing Script loader.
- **Script loader and timing compiler** (exist): extended as below. The timing compiler keeps its word-timer interface so a voice engine can replace the reading-speed estimate later without changing Scripts.
- **Stage**: resolves the Script's stage declaration into Component instances bound to Models, builds the index of addressable element ids, validates every Cue against it (target exists, unambiguous, action supported), and computes the state of every element at any time by folding the Cues up to that time.
- **Components**: pure functions of (parameters, Model, element states, time) returning a display list. The core ships the Components month one needs: graph/pipeline diagram (stages laid out in lanes, auto-laid-out with dagre where lanes aren't given), timeline (lanes over time with blocks and a moving "now" line), latency bar (a measured span with a label) and callout (text card). Plots, equations and code blocks are a later spec.
- **Display list**: a small set of drawing primitives (rect, ellipse, line/polyline with optional arrowheads and dashes, text, group) with ids, opacity and transforms. Components never emit raw SVG; this one representation serialises to SVG for frames and to Excalidraw elements for Snapshots, so every Component is exportable for free.
- **Frame function (Seam A)**: given a loaded project, a Script and a time, returns the SVG document for that frame, including the caption band and its text when captions are on. Pure and deterministic; runs in Node and in the browser.
- **Renderer**: bundles the frame function and the compiled scene into a page, runs it in Playwright's pinned Chromium, rasterises each frame, and encodes video with Mediabunny. Fonts are embedded once as data URIs. Writes the full video and the Chapter clips (each rendered as its own segment, not cut from the full video, so each starts on a keyframe and ends on its settled frame).
- **Exporters**: VTT (exists), timeline JSON, Snapshot SVG, Snapshot PNG (rasterised in the same browser), Snapshot Excalidraw, Chapter poster PNG, and the Presentation.
- **Presentation**: a single self-contained HTML file that embeds the compiled scene, the frame function and the fonts, and renders frames live as SVG in the page (no video inside). Arrow keys step Beats (play the Beat, which settles when its last animation ends and, while captions show, its narration has ended, then hold); back jumps to the previous settled frame; a Beat outline lists Chapters and Beats, shows whether the current Beat is still animating or done, and allows jumps; a presenter view shows narration as speaker notes; captions toggle. Works offline in current Chrome, Firefox and Safari.
- **CLI**: `etoki check <script>`, `etoki render <script>`, `etoki snapshot <script> [name…]`, `etoki preview <script>`. `render` takes switches for captions on/off (`--no-captions`) and for which outputs to produce (`--only video,clips,presentation,snapshots,vtt,timeline`, default all; an unknown name is an error listing the valid ones, and nothing is written). Exit codes are non-zero on any problem; messages are written for both people and the Director.
- **Pipeline example Plugin**: a Pipeline Model type (stages with rate, latency and whether they run on the GPU; connections with rates; a schedule with cycle length, per-model rate, offset and period; a time scale for slow motion), a deterministic scheduler simulator that derives, per cycle, which frame goes to which model and when the GPU is busy, the derived end-to-end latency, Director notes, and the generic frame-scheduling example project.
- **Director skill**: a Claude Code skill in the repo. It gathers source material, proposes Chapters and Beats, writes Model and Script, loops on `etoki check`, renders Snapshots (PNG) and inspects them, then reviews with the author. It loads the Director notes of every Plugin in the project. It only ever edits Scripts and Models.

### Script format changes

- `models` becomes a map from a name to a Model file path, so the stage can refer to Models by name.
- New `stage` section (Script-wide in month one): a list of Component instances, each with an id, a Component type (core or `plugin-name/type`), the Model name it draws (if any) and parameters. A per-Chapter stage is a later extension.
- Element ids are either an instance id (the whole Component) or an element id the Component exposes (for the pipeline diagram, the Model's stage ids). A bare id must be unique across the stage; otherwise it must be written qualified as `instance.element`. The Cue target grammar is extended to allow one dot.
- Elements start hidden unless the stage declares them initially visible.
- `appear` on a whole instance shows the instance and every element that has not been explicitly hidden by its own Cue (elements hidden only because they start hidden appear with it); `appear` on one element also brings in its instance; `hide` on an instance hides it as a whole and keeps its elements' states, so the instance can come back as it was. Found building the example: a finished schedule had to come in mid-Script without one Cue per lane and block.
- Stage instance ids share one namespace with Chapter, Beat and Snapshot ids, so a Chapter can't be called `schedule` when an instance is.
- Format version stays `etoki: 1` until the first public release; breaking changes before then are allowed.

### Cues

- Core action vocabulary: `appear`, `hide`, `highlight`, `dim` (everything else fades back), `pulse` (a brief emphasis), `flow` (a token travels along a connection), `focus` (camera pans and zooms to the target; `focus all` resets), `reveal` (draws progressively, e.g. a latency bar growing) and `play <from>..<to>` (advances a time-based Component such as the timeline through a range of its own clock).
- Components declare which actions each of their elements supports; Plugins can add actions for their Components.
- `dim` on an element keeps that element clear, even when it is nested inside another element that dims (a block in a lane), and fades everything else in its instance.
- Each action has a default transition length (about 0.4 s, eased in and out), overridable by an argument; state at any time is a deterministic function of the Cues before it.
- Captions on/off is a render switch; the timing is identical either way.

### Frame and layout

- 1920×1080 at 30 fps by default, configurable in project settings.
- The bottom band (about 15% of the height) is reserved for captions in every version; Components lay out only above it, so captioned and silent versions differ only in the caption text.
- Default theme: clean, Inter (embedded, OFL), restrained palette; theme colours and font are project settings. `theme.font` is Inter (default) or a font file (woff2, woff, ttf) relative to the project, embedded once into SVG frames, Snapshots and the Presentation; a system font name is a check error, since it would make renders machine-dependent and the output not self-contained. A sketchy theme is a later spec.

### Outputs on disk

One folder per Script containing: the full video, one clip and one poster per Chapter (numbered in order and named by Chapter id), the Presentation file, a Snapshots folder (SVG, PNG and Excalidraw per Snapshot name), the VTT file and the timeline JSON. Determinism: same project, same Etoki version and same pinned browser give byte-identical files.

### Settled frame, areas, lanes and the latency bar (from the review fix pass)

- A Beat's settled frame is at `max(beat.start, beat.end - 0.5/fps)`, half a frame before its end, so a Cue on the next Beat's first word has not fired. One function defines it; Snapshots, Chapter posters, the Presentation's settled phase and the caption-band and area checks all use it.
- A Chapter's poster is the settled frame of its last Beat (not its first frame, which showed the previous Chapter's picture).
- A stage instance may declare an `area`: a region of the stage above the caption band, as fractions `{x, y, width, height}` from 0 to 1, default the whole stage. A Component lays out in that region (`DrawContext.area`). `etoki check` reports two instances on screen together on a settled frame whose areas overlap, with how to fix it. The pipeline Plugin's `reserve` and `align` params are gone.
- The latency bar is a core Component (`latency-bar`): named segments (name, milliseconds, plain or accent) laid end to end with their total, from params or a Model; `reveal` grows it. Every segment is labelled with its name and milliseconds, inside it when they fit, else under the bar on a leader line. The pipeline Plugin's `latency-bar` is a thin wrapper feeding it the Model's slowest path.
- The core graph takes optional lanes: a node may name a `lane`, and `lanes` (optional) lists them in order with labels. Lanes are drawn as labelled bands (rows when the graph runs right, columns when it runs down) and are elements Cues can target; nodes keep dagre's ranks along the flow. Without lanes, dagre lays the graph out as before.
- Core Cue actions are a `CoreAction` type with shared presets (`ACTION_PRESETS`) that core Components use; Plugin actions stay strings.

### Accepted additions (found while building)

- `etoki schema` prints the Script's JSON Schema; `etoki notes <project|script>` prints the Cue actions, Components with their params, Model types and every Plugin's Director notes; `etoki snapshot --every-beat` exports the settled frame of every Beat for the Director's review.
- The stage derives two actions from `dim`, `undim` (the dimmed target stays clear) and `restore` (a `dim` on a whole instance brings its elements back); Cues and Plugins cannot use these names.
- A Component may provide `checkCue` to validate a Cue's arguments at check time (e.g. the timeline's `play <from>..<to>`).
- `theme.warning` is the colour of things that are wrong, such as overlapping work on a timeline.

### Excalidraw export

- Rect and ellipse map to their Excalidraw shapes, text to text (bound to its container where the display list groups them), lines and arrows to Excalidraw arrows bound to the shapes they connect, groups to Excalidraw groups.
- Element ids are kept as readable Excalidraw ids. Only elements visible at the settled frame are exported, with their settled styles.
- Hand edits to an exported file never flow back (ADR 0001).

## Testing Decisions

- **Good tests check behaviour at a seam, never internals.** They describe what an author or viewer would observe (an element is visible and highlighted at the end of a Beat; a file exists and has the right duration), so refactoring internals never breaks them.
- **Seam A (frame function), most tests.** Fast, in Node, no browser. Tests load small fixture projects and assert on the returned SVG by querying elements by their readable ids and state attributes (every drawn element carries its Etoki id and visibility/emphasis state as data attributes), not by comparing pixels or full SVG text. This seam covers project and Plugin loading, Model validation, Cue validation and resolution, state folding, layout, every core Component, the caption band and the pipeline Plugin's simulator (asserted through the timeline blocks it produces, e.g. frame 0 is assigned to the detector, starting at 0 ms and lasting the detector's latency).
- **Seam B (CLI end to end), few tests.** Run the CLI on the frame-scheduling example and on a tiny fixture project in the pinned headless Chromium; assert on files: every expected output exists, the video and each Chapter clip have the expected duration and frame count (read back with Mediabunny), the number of clips equals the number of Chapters, the VTT text matches the narration, the Excalidraw file is valid JSON containing the expected readable ids, the Presentation is a single file with no external references, `check` exits non-zero with the expected messages on a broken project, and two renders are byte-identical.
- **Prior art:** the existing Script, Cue and timeline tests (fixture YAML in, behaviour out, every problem collected) are the model for Seam A tests and remain as they are; the SVG-to-video spike is the starting point for the Seam B harness.
- **Not tested automatically in month one:** the Director's judgement and the Presentation's keyboard interaction beyond loading without errors; both are reviewed by hand.

## Out of Scope

- Voice and narration audio (milestone 2; the timing compiler's word-timer interface is the extension point).
- The Editor and writing GUI edits back into the Script (its own spec).
- Plots, equations (MathJax), code blocks, 3D, Manim clips.
- Per-Chapter stages, multiple stages per Script, sketchy theme.
- `.drawio` and Excalidraw-embedded SVG Snapshots; importing hand edits back from Excalidraw.
- Architecture-model inputs (C4, Structurizr, reading draw.io files).
- Other formats from the original plan: WebM/ProRes/GIF/PNG sequences/HLS, generated `.pptx`.
- CI templates beyond one example in the README; a community Plugin registry; publishing to npm.
- The two other explainers (AI processing pipeline, ticket workflow).

## Further Notes

- Every example must use generic names; no employer-internal names, docs or Models in the repo.
- Licences to confirm with the employer before shipping at work: Mediabunny (MPL-2.0); ELK.js (EPL-2.0) only if ever enabled.
- Ubuntu's Node package has no built-in TypeScript stripping; keep everything that runs under Node bundled with esbuild.
- The Script format should be shaped by building the example, not designed ahead of it; expect the stage and Cue details above to change as the frame-scheduling explainer gets built, and update this spec when they do.

## Comments

- 2026-11-30: All 15 tickets built and merged on month-one-captioned-explainer, plus a code-review fix pass. Hand checks left in tickets 09, 11 and 14.
- 2026-11-30: Hand checks in tickets 09, 11 and 14 done by the user: all good. Added after the review: the Beat outline, autoplay and karaoke captions in the Presentation and video (see ticket 09).
