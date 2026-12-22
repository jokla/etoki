# 02: `etoki setup`, and a clear message without Chromium

**What to build:** `etoki setup` downloads the headless Chromium of the pinned Playwright and, in a voiced project, the voice model, saying what and how big before it starts. Any command that needs Chromium and does not find it names `npx etoki setup`.

**Blocked by:** none

**Status:** resolved

- [x] Run again, it downloads nothing and says that all is there
- [x] No stack trace without Chromium: `render`, `snapshot`, `check` in a voiced project, `preview`, `parts`
- [x] The headless Chromium alone renders video, voice and 3D with unchanged hashes; `--gpu` still works
- [x] `ETOKI_VOICE_MODEL` is respected, and nothing is downloaded with it
- [x] A failed download says what to do, and leaves nothing half done

## Answer

`src/browser.ts` starts Chromium for every command and puts Playwright's errors in Etoki's words, also when the system lacks libraries (tested with a made-up message only). With the headless Chromium alone, the frame-scheduling video has the same bytes, and `--gpu` works.

## Comments
