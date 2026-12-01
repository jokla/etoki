# 04: The Presentation plays the voice

**What to build:** The Presentation embeds each narrated Beat's speech as Opus in WebM (encoded with WebCodecs in the render browser) and stays one offline HTML file. Key V toggles the voice, which is off by default, and the Beat outline shows whether it is on. With the voice on, stepping to a Beat plays its audio from the Beat's start, stepping away or back stops it, and a Beat settles only once its narration has ended. Autoplay with the voice on waits for the narration too.

**Blocked by:** 01

**Status:** resolved

- [x] Seam B: the Presentation is still a single file with no external references, and holds one audio clip per narrated Beat
- [x] Seam B: in headless Chromium, with the voice toggled on, stepping to a Beat starts its audio element at 0 and stepping on stops it (checked through page state, not sound)
- [x] Silent Beats (fixed duration, no narration) have no audio and behave as before
- [x] By hand: the voice toggle, stepping and autoplay sound right in Chrome and Firefox (recorded in Comments)

## Comments

- 2026-11-30: Built on `voice-04-presentation`. The render browser encodes each narrated Beat's speech (cut at the Beat's end, as in the video) as Opus 32 kbps in WebM (`encodeVoiceClips`, creation time pinned; byte-identical across renders). `presentationVoice(session, timeline, voice)` in `src/render/render.ts` returns them by Beat id, and `buildPresentation({..., voice?})` puts them in the embedded JSON (`PresentationData.voice`), so the markup still has no `src`/`href`. The page makes one `<audio data-etoki-beat>` per narrated Beat, V or the `#voice` outline button toggles it (shown only in a voiced Presentation; `data-etoki-voice` on the body), and while a Beat speaks its clock follows the audio, so it settles and autoplay moves on only after the narration. `Pacing.voice` (optional) settles at the narration end like captions. Tests: `test/voice-presentation.test.ts` (real engine, skips with a hint without the model), fixture `test/fixtures/voiced-presentation` (two spoken Beats around a silent one), plus a pure `playLength` case. `renderProject` embeds the voice only when `RenderOptions.voice` is given and `voiceTrack` is not false, so `--no-voice` (03) also leaves the Presentation silent, with no toggle (tested). The Chrome/Firefox hand check is still to do.
- 2026-11-30: Merged into voice-narration. Only the Chrome/Firefox hand check remains (Firefox playback of the Opus/WebM clips untried), hence ready-for-human.
- 2026-12-01: Chrome and Firefox hand check done by the author: voice toggle, stepping and autoplay sound right. Resolved.
