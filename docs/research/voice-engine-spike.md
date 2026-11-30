# Spike: which local Kokoro engine speaks the narration

30 November 2026. Code: [spike/voice-engine](../../spike/voice-engine). Run with `npm run spike:voice-engine` after the throwaway installs below.

**Question:** should Etoki speak narration with HeadTTS (Kokoro ONNX inside the Chromium that already renders the frames) or with Python `kokoro` in a separate process, judged on word-timing accuracy and licence?

**Answer: HeadTTS, on its WASM backend in the pinned render Chromium.** Both engines time words accurately enough for Cues. HeadTTS needs no correction, keeps the TypeScript-only core of [ADR 0003](../adr/0003-typescript-single-runtime.md), and has no GPL code. Python `kokoro` is tighter once a constant offset is removed, but by default it loads eSpeak NG (GPL-3.0) and adds a Python runtime.

## What was measured

Both engines spoke the same 12 lines with the same Kokoro-82M v1.0 voice (`af_heart`, speed 1): every Beat of the month-one example Script, with Cues stripped by Etoki's own `parseNarration`, plus four lines full of digits, units, abbreviations and product names (183 words in total, about 75 s of audio). Each engine reports its own word timings. Both derive them from Kokoro's predicted phoneme durations, not from listening to the audio.

To find where the words really are, each WAV was force-aligned to its words with torchaudio's MMS_FA, a wav2vec2 CTC aligner that is independent of Kokoro. It is a measuring tool only: its weights are CC-BY-NC, so they are never shipped. As a second reference that trusts no model, the 26 words that follow a pause were also checked against the point where the audio's energy rises again.

A Cue fires on its word's **start**, so start error is what matters. The karaoke captions also use word ends. At 30 fps one frame is 33 ms.

## Results

| Word starts, engine minus aligner | Python `kokoro` 0.9.4 | HeadTTS 1.4.0 (WASM, fp32) |
| --- | --- | --- |
| Bias (mean error) | −61 ms (early) | +35 ms (late) |
| Spread around the bias, median / p95 | 10 / 42 ms | 20 / 69 ms |
| Within 1 frame / 2 frames, as reported | 5% / 75% | 39% / 82% |
| Within 1 frame / 2 frames, bias removed | 91% / 97% | 68% / 93% |
| Worst error | 183 ms | 118 ms |
| Bias against energy onset after a pause | −72 ms | +8 ms |

- **Both are good enough for Cues.** With the bias removed, more than 9 words in 10 start within 2 frames for both engines. Python's bias is constant (−61 ms against the aligner, −72 ms against energy onsets), so a fixed +65 ms shift would make it the more precise of the two. HeadTTS already applies its own −10 ms shift and lands a frame late at most, which looks natural: a visual that follows its word by 30 ms reads as in sync, one that comes early does not.
- **Word ends are poor for both** before a pause (p95 above 400 ms), because a word's end runs on into the following silence. Captions should end a word no later than the next word starts, or a few frames after its start when nothing follows. HeadTTS also gives the very last word of a line no end (`total/latency.` came back as `null`).
- **Word mapping.** HeadTTS returns exactly one timing per whitespace-separated word of its input, which is how Etoki counts words for Cues. That held for `16.7`, `v2.1`, `MP4`, `doesn't` and words with punctuation attached. Python `kokoro` returns misaki tokens with punctuation split off, which the spike had to map back to Etoki words by character position.
- **Determinism.** HeadTTS gave byte-identical audio and timings when run twice. Python `kokoro` did not until the spike seeded `torch` per line, because the vocoder adds random noise. After that it was identical too.
- **Backends.** WebGPU works in headless Chromium only with `--enable-unsafe-webgpu --enable-features=Vulkan --use-angle=vulkan`. It is about 30× faster than real time against 2.6× for WASM (8 cores). Word timings are identical on both backends, but the audio bytes differ. Exported files must therefore come from one pinned backend, WASM, the same way frames come from one pinned browser ([SVG spike](svg-video-spike.md)). WebGPU can still speed up previews.
- **Speed.** Python on CPU ran at 15× real time and HeadTTS on WASM at 2.6×. A three-minute explainer takes about 70 s of synthesis on WASM. Caching each Beat's audio by its text and voice makes re-renders free when only the visuals change.
- **Pronunciation was not judged.** The two engines phonemise differently (misaki with spaCy against HeadTTS's CMU-dictionary module), so the audio differs. Neither was listened to here; the WAVs are in `out/spike/voice/{kokoro-py,headtts}/` for a hand check.

## Licences

| | Python `kokoro` | HeadTTS |
| --- | --- | --- |
| Engine | `kokoro` Apache-2.0, `misaki` Apache-2.0 | `@met4citizen/headtts` MIT |
| Model | Kokoro-82M, Apache-2.0 | Kokoro-82M ONNX (timestamped), Apache-2.0 |
| Runtime | PyTorch (BSD/Apache), spaCy and `en_core_web_sm` (MIT) | transformers.js (Apache-2.0), onnxruntime-web (MIT) |
| Pronunciation | misaki, and for unknown words **eSpeak NG via `phonemizer-fork` and `espeakng-loader` (GPL-3.0)**, loaded by default. Without it, unknown words are silently skipped | CMU Pronouncing Dictionary (BSD-2-Clause) plus MIT rules; no eSpeak |
| Other | `num2words` (LGPL-2.1) | `ws` (MIT, server mode only) |

Python `kokoro` could still be used as a separate program, which keeps the GPL away from Etoki's Apache-2.0 code. But anyone who bundles it takes on GPL-3.0 obligations, and switching eSpeak off loses words. HeadTTS has no copyleft dependency.

## Consequences for Etoki

- Voice runs as HeadTTS in the render page, WASM fp32, with the Kokoro ONNX model and the dictionary vendored or cached, not fetched from a CDN at render time. The spike served transformers.js locally; HeadTTS itself defaults to jsDelivr and the model to the Hugging Face Hub.
- Use the engine's word starts as they are. Cap word ends for captions as described above.
- A voice-backed `WordTimer` needs its timings before compiling the timeline, while `WordTimer.time` is synchronous. Synthesise each Beat first (cached), then hand the compiler a timer that looks the timings up.
- Not covered: listening for mispronunciations, voices other than `af_heart`, languages other than US English, speed settings other than 1, and narration long enough for HeadTTS to split it into several chunks inside one line.

## Re-running

The installs are throwaway and live under `out/` (ignored by git). `kokoro` 0.9.4 needs Python below 3.13, so uv fetches a 3.12:

```bash
python3 -m venv out/spike/voice/uvboot && out/spike/voice/uvboot/bin/pip install uv
out/spike/voice/uvboot/bin/uv python install 3.12
out/spike/voice/uvboot/bin/uv venv -p 3.12 out/spike/voice/.venv
VIRTUAL_ENV=out/spike/voice/.venv out/spike/voice/uvboot/bin/uv pip install torch torchaudio kokoro==0.9.4 soundfile pip \
  en_core_web_sm@https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl
mkdir -p out/spike/voice/node && cd out/spike/voice/node && echo '{"private":true}' > package.json && npm install @met4citizen/headtts@1.4.0
```

`npm run spike:voice-engine -- py`, `-- head` or `-- align` runs one step. `HEAD_ENDPOINTS=webgpu HEAD_ARGS="--enable-unsafe-webgpu --enable-features=Vulkan --use-angle=vulkan"` tries WebGPU. The first run downloads the Kokoro models (about 330 MB each) and the MMS_FA aligner (1.2 GB).
