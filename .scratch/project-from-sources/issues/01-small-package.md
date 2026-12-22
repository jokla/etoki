# 01: A small package that works outside the repo

**What to build:** `npm run pack` writes `etoki-<version>.tgz` and `etoki-plugin-3d-<version>.tgz` into `out/packages/`. Installed in an empty folder they run `check`, `render` and the voice. The voice engine's files ship in `dist/voice/`, so `onnxruntime-node` and `sharp` are no longer installed.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] `files` lists only what is needed, in both packages; `"private": true` stays
- [ ] The build copies HeadTTS, transformers.js and ONNX Runtime's WASM, with their licences; the engine is found there in a checkout too
- [ ] The engine's name and the hashes of speech and videos are unchanged
- [ ] Playwright has an exact version
- [ ] `LICENSE`, and notices for everything in the bundles, Mediabunny's MPL-2.0 included
- [ ] `node_modules` is at most 150 MB without 3D, and 260 MB with 3D and its CAD packages
- [ ] An ADR for shipping the voice engine

## Comments
