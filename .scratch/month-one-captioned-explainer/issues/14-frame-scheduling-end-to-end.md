# 14: Frame-scheduling explainer, end to end

**What to build:** The full generic frame-scheduling example (camera, frame router with a scheduler, three AI models sharing one GPU, compositor, display; end-to-end latency; one animated 100 ms schedule cycle) renders every output: captioned video, Chapter clips and posters, Presentation, Snapshots (SVG, PNG, Excalidraw), VTT and timeline JSON. Adjust the Script format and this spec where building it shows they were wrong.

**Blocked by:** 03, 07, 09, 11, 13

**Status:** resolved

- [x] `etoki check` passes on the example
- [x] Seam B tests run on the example itself and check every output
- [x] Two renders of the example are byte-identical
- [x] The rendered video and Snapshots are reviewed by the user and the review is recorded in the ticket's comments
- [x] Any format change discovered is reflected in the spec and the glossary

## Comments

**Agent (ticket 14 build):** The example project is `examples/frame-scheduling/` (`etoki.yaml`, `models/pipeline.yaml`, `scripts/frame-scheduling.yaml`), drafted with the Director skill from the month-one prompt plus the pipeline config, checked with `etoki check` and revised from `etoki snapshot --every-beat` PNGs. `test/frame-scheduling.test.ts` renders it twice side by side and checks every output and byte-identity. Full render: 64.1 s of video (3 Chapters, 1924 frames) in about 12 s of rendering, about 25 s wall time.

Format changes found while building it (spec and Director skill updated; the glossary needed no new terms):
- `{<instance> appear}` now shows the instance with every element, so a finished schedule can come in mid-Script.
- `dim` on an element nested in another element (a block in a lane) keeps it clear; before, the dimmed lane faded it too.
- Chapter ids share a namespace with stage instance ids, so the Chapters are `pipeline`, `scheduling` and `end-to-end`.

Still weak: each Chapter poster shows the previous Chapter's picture (the swap Cues fire on the first word); the latency bar's short segments (router, compositor, display) have no labels; Chapter 1 leaves the bottom third empty because the diagram keeps `reserve: 300` for the latency bar in Chapter 3.

Waiting on the user: watch the video, open a `.excalidraw` Snapshot in excalidraw.com and try the clips in PowerPoint, then record the review here.

- 2026-11-30: Built and merged on month-one-captioned-explainer. The unticked box needs a person.
- 2026-11-30: Hand-checked by the user: all good.
