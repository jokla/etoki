# Narration is spoken by HeadTTS inside the render browser

Etoki speaks narration with HeadTTS, which runs Kokoro-82M (ONNX) through transformers.js in a Web Worker of the same pinned Chromium that renders the frames. Exported files always use its WASM backend at fp32. Word timings come from the engine and are used as they are. The engine, its dictionary and the model are served locally to the page, never fetched from a CDN at render time. We chose this because the [voice-engine spike](../research/voice-engine-spike.md) found its word starts accurate enough for Cues without correction (82% within 2 frames of the audio, at most a frame late). It also returns exactly one timing per Etoki word, its audio is byte-identical across runs, every dependency is MIT, Apache or BSD, and it keeps the core TypeScript-only ([ADR 0003](0003-typescript-single-runtime.md)).

## Considered Options

- **Python `kokoro`:** the same model, and tighter word starts once a constant 65 ms shift is applied. Rejected because it adds a Python runtime and, by default, loads eSpeak NG (GPL-3.0) to pronounce unknown words. Without eSpeak it silently drops those words. It could return as an optional generator.
- **HeadTTS on WebGPU for exports:** about 10× faster than WASM with identical word timings, but the audio bytes differ from WASM and it needs unsafe flags in headless Chromium. It is allowed for previews only.
- **A cloud voice:** ruled out. Narration is generated locally, never by a cloud service.

## Consequences

Synthesis runs at about 2.6× real time, so each Beat's audio is cached by its text and voice settings. The Kokoro model (about 330 MB) is downloaded once into a local cache. Pronunciation follows HeadTTS's CMU-dictionary module, not misaki, so Etoki needs a way to correct words it says wrongly.

That dictionary has each word as it is said alone, so small words such as "it", "to" and "was" were stressed like nouns. Etoki gives them to Kokoro without stress (`src/voice/pronounce.ts`), and whole sentences together instead of one at a time, which a voice says more naturally.

Kokoro has no setting for emotion. A mood scales the half of the voice's own style numbers that holds its melody, and its pace (`src/voice/mood.ts`): one voice, calmer or livelier, and still the same bytes each time. Changing any of this changes the engine's name, so that all speech is spoken again.
