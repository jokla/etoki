# 14: Frame-scheduling explainer, end to end

**What to build:** The full generic frame-scheduling example (camera, frame router with a scheduler, three AI models sharing one GPU, compositor, display; end-to-end latency; one animated 100 ms schedule cycle) renders every output: captioned video, Chapter clips and posters, Presentation, Snapshots (SVG, PNG, Excalidraw), VTT and timeline JSON. Adjust the Script format and this spec where building it shows they were wrong.

**Blocked by:** 03, 07, 09, 11, 13

**Status:** ready-for-agent

- [ ] `etoki check` passes on the example
- [ ] Seam B tests run on the example itself and check every output
- [ ] Two renders of the example are byte-identical
- [ ] The rendered video and Snapshots are reviewed by the user and the review is recorded in the ticket's comments
- [ ] Any format change discovered is reflected in the spec and the glossary
