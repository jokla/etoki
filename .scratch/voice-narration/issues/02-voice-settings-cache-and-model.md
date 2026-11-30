# 02: Voice settings, speech cache and the model download

**What to build:** The `voice` section of `etoki.yaml` (`name`, `speed`), checked with clear errors (an unknown voice lists the valid ones; a speed out of 0.5–2). Each Beat's speech is cached in `.etoki/voice/`, keyed by a hash of the text sent to the engine, the voice, the speed, the engine and model versions and the backend, so only new or edited Beats are spoken. The first run reports the model download and where it went. An environment variable points to a folder holding the model for offline machines, and a missing or broken model is an error saying how to fix it. Commands report how many Beats were spoken and how many came from the cache. `timeline.json` records the timing source.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Seam A: unknown voice name, out-of-range speed and unknown keys are check errors naming the setting
- [ ] Seam A (fake engine): changing one Beat's narration, the voice or the speed misses the cache only for what changed; a visual-only edit hits it for every Beat
- [ ] Seam B: a second render of the narrated fixture speaks no Beats and is byte-identical to the first
- [ ] Seam B: with the model folder variable pointing to an empty folder, render fails with a message naming the variable and the download
- [ ] `timeline.json` says `voice` (name, speed, engine) or `reading-speed`

## Comments
