# Own scene model; Excalidraw and draw.io are export targets only

Diagrams are described in Etoki's own model (nodes, edges and groups with readable ids), written directly or computed from a Model, and laid out automatically (dagre by default, hand-written lane layouts for pipelines and timelines). Excalidraw (primary) and draw.io (secondary) are one-way export formats for Snapshots. We chose this because diagram tools store fixed coordinates, so a hand-drawn file cannot re-lay itself out when, for example, a service is added to a pipeline, and "visuals as code" is the core requirement.

## Considered Options

- **Excalidraw as layout source:** MIT, AI-writable JSON, human-editable; rejected as source because layouts are static. Kept as the main Snapshot export (SVG with embedded scene reopens for editing).
- **tldraw:** SDK requires a licence key in production.
- **draw.io as source:** mxGraph XML is hard for AI to write and for Etoki to animate.
- **Mermaid / D2:** AI-friendly but auto-laid-out with no way to hand-place things; not editable visually.

## Consequences

A Snapshot edited by hand in Excalidraw is cut off from the video. Importing position tweaks back into the Script as pinned overrides (matched by id) is a possible later feature, not v1.
