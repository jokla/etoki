# The voice engine ships inside Etoki's package

The build copies the files the voice page loads (HeadTTS and its dictionary, transformers.js, ONNX Runtime's WASM: 30 MB) into `dist/voice`, and their packages are development dependencies only. Depending on them normally made an install 832 MB, of which 593 MB was `onnxruntime-node` and `sharp`: transformers.js needs these in Node, but Etoki's voice runs only in the browser ([ADR 0005](0005-headtts-voice-in-the-render-browser.md)). npm gives a package no way to leave out what a dependency brings; only the project that installs it can. A checkout and an install both read `dist/voice`, so what is tested is what is shipped.

## Consequences

- An install takes about 90 MB. Chromium and the voice model still come on top, once per user (`etoki setup`).
- The three packages have exact versions, or one the lock file fixes, and an update reaches users only with a new Etoki. The engine's name in the speech cache is made from their versions (`dist/voice/engine.json`), as before.
- Etoki redistributes others' code, also in its bundles, so the build writes their licences into `dist/THIRD-PARTY-NOTICES.md` and stops when one is missing.
