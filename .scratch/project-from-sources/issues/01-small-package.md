# 01: A small package that works outside the repo

**What to build:** `npm run pack` writes `etoki-<version>.tgz` and `etoki-plugin-3d-<version>.tgz` into `out/packages/`. Installed in an empty folder they run `check`, `render` and the voice. The voice engine's files ship in `dist/voice/`, so `onnxruntime-node` and `sharp` are no longer installed.

**Blocked by:** none

**Status:** resolved

- [x] `files` lists only what is needed, in both packages; `"private": true` stays
- [x] The build copies HeadTTS, transformers.js and ONNX Runtime's WASM, with their licences; the engine is found there in a checkout too
- [x] The engine's name and the hashes of speech and videos are unchanged
- [x] Playwright has an exact version
- [x] `LICENSE`, and notices for everything in the bundles, Mediabunny's MPL-2.0 included
- [x] `node_modules` is at most 150 MB without 3D, and 260 MB with 3D and its CAD packages
- [x] An ADR for shipping the voice engine

## Answer

The voice files are copied by `scripts/voice-files.mjs`, licences written by `scripts/notices.mjs`, packages by `scripts/pack.mjs` ([ADR 0008](../../../docs/adr/0008-voice-engine-shipped-in-the-package.md)). `node_modules` takes 90 MB (before: 832), 247 MB with 3D and its CAD packages. The frame-scheduling video has the same bytes as before the change, and its cached speech is still found. An editor's hidden lock file beside the skill would have been packed; the build now leaves hidden files out.

## Comments
