# Render everything as SVG in the browser; no GSAP, no HyperFrames in the core

Every Component is a pure function of its parameters and a time position that returns SVG, animated by a small in-house tween/easing module. Video frames are rasterised from that SVG and encoded in the page with Mediabunny; Playwright only runs the same page headless for command-line renders. Everything (including equations via MathJax SVG and code blocks) is SVG, so any frame can become a Snapshot and we avoid the cross-browser risk of putting HTML into video frames.

## Considered Options

- **HyperFrames:** Apache-2.0 and popular, but first released March 2026, ~690 versions since, experimental frame API, telemetry on by default, paid Studio tier. May return later as an optional backend.
- **GSAP:** free but under Webflow's own licence, which forbids use in visual animation-editing tools that compete with Webflow; the Etoki Editor arguably is one.
- **Motion Canvas / Revideo:** canvas-only (no SVG Snapshots); Motion Canvas stalled since Dec 2024, Revideo now commercial.
- **Theatre.js:** editor is AGPL and inactive since May 2024.
- **manim-web:** heavy and single-maintainer. Python ManimCE (MIT) stays available as an optional clip generator.

## Consequences

Mediabunny is MPL-2.0 (and ELK.js, if ever enabled, EPL-2.0): check with the employer before shipping at work. See docs/research/rendering-stack.md.

Amended by [ADR 0006](0006-picture-layer-for-pixels.md): a Component may also draw pixels into a picture layer.
