# Domain Models and Components live in Plugins outside the core repo

The Etoki repo ships the engine, the Script format and a small set of common Models and Components; anything domain-specific (for example a video-pipeline Model with a scheduler simulator) is a Plugin in its own package, owned by its author, private or shared. This keeps the core generic and lets companies keep internal Models out of the open-source repo. The repo does ship one example Plugin under `examples/`, the pipeline Plugin behind the month-one explainer, as a worked example for Plugin authors; it is not part of the core. A separate community repo for sharing Plugins may come later.

**Amendment (21 December 2026):** official Plugins that are generic rather than domain-specific may live in this repo under `plugins/`, as their own packages with their own dependencies. The first is `plugins/3d`, which grows together with the picture layer it draws into ([ADR 0006](0006-picture-layer-for-pixels.md)).
