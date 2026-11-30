# 01: Tracer bullet: one Beat to a narrated MP4

**What to build:** A tiny fixture project with `voice: {}` in `etoki.yaml` and one Beat with an `appear` Cue goes all the way through. `etoki render` speaks the Beat with HeadTTS (WASM, fp32, `af_heart`) in the pinned render Chromium, compiles the timeline from the voice's word timings, and writes an MP4 with an AAC voice track, plus a VTT. This creates the voice engine interface and its fake for tests, the async prepare-voice step and its lookup timer (the loader stays synchronous with an injected timer), the word-end caps, local serving of HeadTTS, transformers.js and the model files to the page, the audio track laid out per Beat, and AAC encoding through `@mediabunny/aac-encoder`. A first-run model download into the per-user cache is enough here; settings and the project cache come in 02.

**Blocked by:** none

**Status:** ready-for-agent

- [x] Seam A (fake engine): the Cue fires at its word's voiced start; each word's end is capped at the next word's start; the Beat lasts its speech plus its hold
- [x] Seam A (fake engine): a word-count mismatch between the engine and Etoki is an error naming the Beat
- [x] Seam B (real engine, skipped with a download hint when the model is not cached): the MP4 has one video track and one AAC audio track; the audio duration matches the video (read back with Mediabunny); the VTT word times match the voice
- [x] Seam B: two renders are byte-identical
- [x] Nothing is fetched from a CDN at render time (the page's network requests go only to the local server)
- [x] A project without `voice` renders exactly as before (existing tests pass unchanged)

## Comments

- 2026-11-30: Built on branch `voice-01-tracer`. Voice engine interface `src/voice/engine.ts` (`VoiceEngine`, `SpeakRequest`, `Speech`, `EngineWord`, `VOICE_SAMPLE_RATE`); fake `src/voice/fake.ts`; prepare voice `src/voice/prepare.ts` (`prepareVoice` -> `PreparedVoice` with the lookup `timer`, per-Beat `beats`, `spoken`); `src/voice/project.ts` (`loadVoicedProject`, `localVoiceEngine`); HeadTTS engine `src/voice/headtts.ts` + page `src/voice/page.ts` (bundled to `dist/voice-page.js`); model cache `src/voice/model.ts` (pinned revision, `~/.cache/etoki/voice/...`); track layout `src/voice/track.ts`; AAC track in `src/render/page.ts`. Only `etoki render` is voiced so far, and only the full video gets the voice track (clips: 03; check/snapshot/preview: 06). The voice browser and the render browser refuse every non-local request, and the voice engine fails naming any URL it tried; a successful real render is the evidence that nothing came from a CDN. Seam B tests live in `test/voice-render.test.ts` and skip with a download hint when the model is missing.
