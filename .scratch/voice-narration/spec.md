Status: ready-for-human

# Spec: Voice, narrated explainers

Covers milestone 2 of the plan. Etoki speaks each Beat's narration with a local voice and puts it in the video, the Chapter clips and the Presentation. The voice's word timings replace the reading-speed estimate, so Cues and captions follow what is actually said. The engine is HeadTTS in the render browser ([ADR 0005](../../docs/adr/0005-headtts-voice-in-the-render-browser.md)), chosen by the [voice-engine spike](../../docs/research/voice-engine-spike.md). The two further explainers (milestone 3) and the Editor (milestone 4) get their own specs.

## Problem Statement

A month-one explainer is captioned but silent. Viewers have to read the captions while also watching the diagram, which splits their attention, and an explainer is meant to talk them through a picture. Its timing is a reading-speed estimate, so recording a voice-over by hand would never match the Cues: a highlight lands half a second before or after its word, and every Script edit would mean re-recording. Sending narration to a cloud voice is ruled out, since internal docs must not leave the author's machine.

## Solution

When a project names a voice, Etoki speaks every Beat's narration locally with Kokoro and uses the voice's own word timings for the whole timeline. Cues fire on their spoken words, the karaoke captions highlight words as they are said, and Beats last as long as their speech plus their hold. The video and each Chapter clip get the voice track, and the Presentation can play each Beat's voice as it plays the Beat. The Script does not change: the same narration with the same Cues is now spoken.

Speech is cached per Beat, so re-rendering after a visual change, or after editing one Beat, only synthesises what changed. A project-wide list of pronunciations fixes words the voice says wrongly without changing the captions.

The proof is the frame-scheduling example, narrated end to end.

## User Stories

### Narration

1. As an explainer author, I want to name a voice in the project settings and get a narrated video from the same Script, so that adding narration costs me nothing.
2. As an explainer author, I want the voice generated on my machine, never by a cloud service, so that my internal docs stay private.
3. As an explainer author, I want to choose the voice and its speed, so that the narration suits my audience.
4. As a viewer, I want each animation to happen as its word is spoken, so that what I hear and what I see are the same idea.
5. As a viewer, I want the karaoke captions to highlight each word as it is said, so that captions and voice agree.
6. As an explainer author, I want every Beat to last as long as its speech plus its hold, so that the voice is never cut off and pause points stay where they were.
7. As an explainer author, I want a Cue offset such as `+0.3s` to still work, measured from the spoken word, so that fine-tuning carries over.
8. As an explainer author, I want to tell Etoki how to pronounce a word it says wrongly (such as `kubectl` or a product name) once for the whole project, so that the captions still show the word as written.
9. As an explainer author, I want Beats with a fixed duration and no narration to stay silent, so that visual moments still work.

### Outputs

10. As a doc reader, I want the MP4 to have a voice track that plays everywhere MP4 plays, including PowerPoint and the browser, so that I can listen instead of read.
11. As a presenter using PowerPoint, I want each Chapter clip to carry its part of the voice, starting and ending with the Chapter, so that a slide plays its narration by itself.
12. As an explainer author, I want to render a silent version of a voiced project with a switch (`--no-voice`), with exactly the same timing, so that captioned-silent and narrated versions match frame for frame.
13. As an explainer author, I want captions and voice to be independent switches, so that I can make a narrated video with or without captions.
14. As a presenter, I want the Presentation to play each Beat's voice when I step to it, and to stop it when I step away, so that the Presentation can talk for me.
15. As a presenter, I want the voice on by default in the Presentation and a key to toggle it, so that the Presentation tells the story by itself and I can still silence it to talk over it live.
16. As a presenter, I want autoplay with the voice on to wait for each Beat's narration to finish, so that the Presentation plays like the video.
17. As an explainer author, I want the `.vtt` and `timeline.json` to use the voice's timings, so that every output agrees.
18. As an explainer author, I want two renders of a voiced project to give byte-identical files, so that CI and reviewers can still tell when a video really changed.

### Working with it

19. As an explainer author, I want re-rendering after a visual-only change to reuse the cached speech, so that iterating stays fast.
20. As an explainer author, I want editing one Beat's narration to re-synthesise only that Beat, so that changes are quick.
21. As an explainer author, I want the first render to download the voice model once and say so, so that I know why it is slow and where it went.
22. As an explainer author, I want to render offline once the model is downloaded, or after copying it in by hand, so that a laptop or a locked-down CI runner works.
23. As an explainer author, I want `etoki check` to check timing with the voice's timings, so that a Cue pushed out of its Beat by real speech is caught before rendering.
24. As an explainer author, I want `etoki preview` to use the voice's timings and reload quickly after an edit, so that I see the real pacing while I work.
25. As an explainer author, I want a clear error when the voice name is unknown or the model cannot be loaded, so that I can fix the setting.
26. As the Director, I want the voiced word timings in `timeline.json` and Beat lengths from `etoki check`, so that I can reason about pacing without listening.
27. As the Director, I want Director notes on voice (pronunciations, how speech sets Beat length, that I can't hear it), so that I use it well and ask the author to listen.

## Implementation Decisions

### Engine (ADR 0005)

- HeadTTS (`@met4citizen/headtts`, MIT) runs in a Web Worker of the pinned render Chromium, with Kokoro-82M v1.0 ONNX (timestamped, Apache-2.0) through transformers.js. Exports always use the WASM backend at fp32, because WebGPU's audio bytes differ from WASM's even though its timings are identical. WebGPU is out of scope for now (see Out of Scope).
- HeadTTS, transformers.js and onnxruntime-web are npm dependencies, served to the page from local files. Nothing is fetched from a CDN at render time.
- The model files are downloaded once from the Hugging Face Hub into a per-user Etoki cache (about 330 MB), then served to the page locally. Etoki says when it downloads and where it puts the files. An environment variable can point to a folder holding the files instead, for offline machines.
- Every engine call goes behind a small **voice engine** interface: speak a Beat's narration with a voice and speed, get PCM and one timing per word. A fake engine for tests returns deterministic timings and a tone.

### Settings and Script

- A new optional `voice` section in `etoki.yaml`: `name` (a Kokoro voice id, default `af_heart`), `speed` (0.5–2, default 1) and `pronounce` (a map from a word as written to what the voice should say, either plain words or Kokoro phonemes). When `voice` is present, the project is **voiced**: every command uses the voice's timings. When it is absent, nothing changes from month one.
- A voiced project ignores the Script's `timing.wordsPerMinute`. The Script format does not change, and `hold` and `duration` mean what they did.
- An unknown voice name, a speed out of range or an empty pronunciation is a check error that names the setting and the valid choices.

### Timing

- Voice timings plug into the timing compiler's existing word-timer interface. Synthesis is asynchronous and in a browser, while the compiler is synchronous and pure. So a new async step, **prepare voice**, speaks every narrated Beat that is not cached and returns a timer that looks Beats up by their words. The project loader keeps its injected timer and stays synchronous.
- The text sent to the engine is the Beat's Etoki words joined by single spaces. A word listed in `pronounce` is sent as HeadTTS input that says one thing and is captioned as the written word, so it still counts as one word. If the engine returns a different number of words than Etoki counted, that is an error naming the Beat. The spike found none, but this is the guard.
- Word starts are used as the engine gives them; the spike measured them at most a frame late. Word ends are capped: a word ends no later than the next word starts. The last word ends where the engine says, or, when the engine gives no end, at the end of the Beat's speech with trailing silence trimmed.
- A Beat's narration ends at its last word's end. Its speech audio starts at the Beat's start, and leading silence is kept because the word times include it. The Beat's hold follows as before.

### Cache

- Each Beat's speech is cached as PCM plus its word timings, keyed by a hash of the text sent to the engine, the voice, the speed, the engine and model versions and the backend. Editing one Beat re-synthesises only that Beat.
- The cache lives in the project, in `.etoki/voice/`. Committing it is optional: a committed cache lets CI render without downloading the model.
- `etoki render`, `check`, `snapshot` and `preview` all prepare the voice first, synthesising only what is missing and reporting how many Beats were spoken.

### Audio in outputs

- The pinned Chromium's WebCodecs encodes Opus but not AAC, and MP4 for PowerPoint needs AAC. The video and the Chapter clips therefore get an AAC-LC track (24 kHz mono, 64 kbps) through Mediabunny's AAC extension (`@mediabunny/aac-encoder`, a WASM build of FFmpeg's AAC encoder), with its worker served locally.
- The renderer lays every Beat's PCM onto one 24 kHz track at the Beat's start time, in the page, before encoding. Speech running past its Beat's end is cut with a 10 ms fade; only trailing silence can be cut, because the Beat ends after the last word. A Chapter clip encodes the same track's slice for its own time range, so it starts and ends with its frames.
- `etoki render --no-voice` leaves the audio track out and keeps the timing. Captions keep their own switch.
- The Presentation embeds each narrated Beat's speech as Opus (encoded with WebCodecs in the render browser, in a WebM container) as data in the one HTML file. While the voice is on (key V; on by default; the setting is shown in the Beat outline), stepping to a Beat plays its audio from the Beat's start, and stepping away stops it. With the voice on, a Beat settles when its narration has ended, as it does with captions.
- `timeline.json` records the timing source (`voice` with name, speed and engine, or `reading-speed`).

### Determinism

- Same project, cache, Etoki version and pinned browser give byte-identical files. The spike found HeadTTS on WASM byte-identical across runs, and the AAC and Opus encoders run in the same pinned browser. A cache made on another machine is used as it is, so voiced renders are identical across machines that share the cache.

### Director

- The Director notes gain a voice section. They say to write pronunciations in `etoki.yaml`, that speech length now sets Beat length (read it from `timeline.json` or `etoki check`), and that the Director cannot hear the voice, so it asks the author to listen to the narrated video before calling it done.

## Testing Decisions

- As in month one, tests check behaviour at a seam, never internals.
- **Seam A (frame function and timeline), with the fake voice engine.** A Cue fires at its word's voiced start. Karaoke captions highlight words at voiced times. Word ends are capped at the next start. A Beat lasts its speech plus its hold. `pronounce` keeps one word per written word. A word-count mismatch is reported with the Beat. Unknown voice settings are check errors. The cache is hit or missed as its key says.
- **Seam B (CLI end to end), with the real engine.** A narrated one-Beat project and the frame-scheduling example render with an audio track whose duration matches the video (read back with Mediabunny). Each Chapter clip's audio matches its Chapter. `--no-voice` gives no audio track and the same frame count. Two renders are byte-identical. A second render synthesises nothing. These tests need the model in the local cache. Without it they are skipped with a message saying how to download it, so they never fail just because the machine is offline.
- **By hand:** listen to the narrated example for mispronunciations and for Cues that feel early or late, check that a Chapter clip plays with sound in PowerPoint, and check the Presentation's voice toggle in Chrome and Firefox.
- **Prior art:** the month-one Seam A and B tests, and `spike/voice-engine` for running HeadTTS in the page.

## Out of Scope

- WebGPU synthesis, for exports or previews. It is about 10× faster but needs unsafe browser flags and gives different audio bytes.
- Voices per Script or per Beat, several speakers, emotion or emphasis markup, and languages other than US English.
- Recording or importing a human voice-over, and aligning it with a forced aligner.
- Background music and sound effects.
- Python `kokoro`, or any other engine.
- Showing or editing word timings in the Editor (the Editor's spec).

## Further Notes

- Licences to confirm with the employer before shipping at work: `@mediabunny/aac-encoder` is MPL-2.0 but contains FFmpeg's AAC encoder (LGPL-2.1) as a separate WASM file. HeadTTS is MIT, Kokoro Apache-2.0, transformers.js Apache-2.0, onnxruntime-web MIT and the CMU dictionary BSD-2-Clause.
- The model download is a file download, not a cloud voice: no narration text leaves the machine.
- Every example keeps generic names. Pronunciations in examples must not name internal products.
