# 02: `etoki setup`, and a clear message without Chromium

**What to build:** `etoki setup` downloads the headless Chromium of the pinned Playwright and, in a voiced project, the voice model, saying what and how big before it starts. Any command that needs Chromium and does not find it names `npx etoki setup`.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] Run again, it downloads nothing and says that all is there
- [ ] No stack trace without Chromium: `render`, `snapshot`, `check` in a voiced project, `preview`, `parts`
- [ ] The headless Chromium alone renders video, voice and 3D with unchanged hashes; `--gpu` still works
- [ ] `ETOKI_VOICE_MODEL` is respected, and nothing is downloaded with it
- [ ] A failed download says what to do, and leaves nothing half done

## Comments
