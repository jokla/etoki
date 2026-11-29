# Domain Models and Components live in Plugins outside the core repo

The Etoki repo ships the engine, the Script format and a small set of common Models and Components; anything domain-specific (for example a video-pipeline Model with a scheduler simulator) is a Plugin in its own package, owned by its author, private or shared. This keeps the core generic and lets companies keep internal Models out of the open-source repo. A separate community repo for sharing Plugins may come later.
