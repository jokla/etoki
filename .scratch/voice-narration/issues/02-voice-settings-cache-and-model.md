# 02: Voice settings, speech cache and the model download

**What to build:** The `voice` section of `etoki.yaml` (`name`, `speed`), checked with clear errors (an unknown voice lists the valid ones; a speed out of 0.5–2). Each Beat's speech is cached in `.etoki/voice/`, keyed by a hash of the text sent to the engine, the voice, the speed, the engine and model versions and the backend, so only new or edited Beats are spoken. The first run reports the model download and where it went. An environment variable points to a folder holding the model for offline machines, and a missing or broken model is an error saying how to fix it. Commands report how many Beats were spoken and how many came from the cache. `timeline.json` records the timing source.

**Blocked by:** 01

**Status:** resolved

- [x] Seam A: unknown voice name, out-of-range speed and unknown keys are check errors naming the setting
- [x] Seam A (fake engine): changing one Beat's narration, the voice or the speed misses the cache only for what changed; a visual-only edit hits it for every Beat
- [x] Seam B: a second render of the narrated fixture speaks no Beats and is byte-identical to the first
- [x] Seam B: with the model folder variable pointing to an empty folder, render fails with a message naming the variable and the download
- [x] `timeline.json` says `voice` (name, speed, engine) or `reading-speed`

## Comments

- 2026-11-30: Built on branch `voice-02-settings-cache`. `voice.name` must be one of the 20 American English Kokoro voices (`VOICE_NAMES` in `src/project/settings.ts`), `voice.speed` 0.5–2. Speech cache in `src/voice/cache.ts`: `<root>/.etoki/voice/<sha256>.pcm` (s16le mono 24 kHz) + `<sha256>.json` (`{engine, request, words}`), key = SHA-256 of `{engine, request}` with the whole `SpeakRequest`, so fields added later (pronunciations) join the key. `loadVoicedProject` caches when given `engineName`; the CLI passes `localVoice(log)` (HeadTTS name known without starting it, so a full cache needs no model). Offline model folder: `ETOKI_VOICE_MODEL` (same layout as the per-user cache; never downloads); missing/broken/undownloadable model is a `VoiceModelError` with the fix. Render prints `Spoke N Beats with <voice>, M from the cache, in X s`. `Timeline.timing` (in timeline.json): `{source: 'voice', name, speed, engine}` or `{source: 'reading-speed', wordsPerMinute}`. Only `render` reports so far; check/snapshot/preview are ticket 06.
- 2026-11-30: Merged into voice-narration. Note: VOICE_NAMES was taken from Kokoro's published list, not checked against the model repo (only af_heart is downloaded locally).
