# 01: Tracer bullet: one Beat to a narrated MP4

**What to build:** A tiny fixture project with `voice: {}` in `etoki.yaml` and one Beat with an `appear` Cue goes all the way through. `etoki render` speaks the Beat with HeadTTS (WASM, fp32, `af_heart`) in the pinned render Chromium, compiles the timeline from the voice's word timings, and writes an MP4 with an AAC voice track, plus a VTT. This creates the voice engine interface and its fake for tests, the async prepare-voice step and its lookup timer (the loader stays synchronous with an injected timer), the word-end caps, local serving of HeadTTS, transformers.js and the model files to the page, the audio track laid out per Beat, and AAC encoding through `@mediabunny/aac-encoder`. A first-run model download into the per-user cache is enough here; settings and the project cache come in 02.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] Seam A (fake engine): the Cue fires at its word's voiced start; each word's end is capped at the next word's start; the Beat lasts its speech plus its hold
- [ ] Seam A (fake engine): a word-count mismatch between the engine and Etoki is an error naming the Beat
- [ ] Seam B (real engine, skipped with a download hint when the model is not cached): the MP4 has one video track and one AAC audio track; the audio duration matches the video (read back with Mediabunny); the VTT word times match the voice
- [ ] Seam B: two renders are byte-identical
- [ ] Nothing is fetched from a CDN at render time (the page's network requests go only to the local server)
- [ ] A project without `voice` renders exactly as before (existing tests pass unchanged)

## Comments
