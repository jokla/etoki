# 05: Pronunciations

**What to build:** `voice.pronounce` in `etoki.yaml` maps a word as written to what the voice should say, as plain words or as Kokoro phonemes. The word is sent to HeadTTS as a speech or phonetic item captioned as the written word, so it still counts as one word for Cues and captions. Matching ignores attached punctuation and is case-sensitive, so `MP4,` matches `MP4`. Each entry changes the cache key of the Beats that use it.

**Blocked by:** 02

**Status:** resolved

- [x] Seam A (fake engine): a pronounced word keeps one timing and its written text in captions and `timeline.json`; its punctuation stays attached
- [x] Seam A: an empty pronunciation is a check error; an entry that no Script uses is fine
- [x] Seam B (real engine): a Beat containing `kubectl` with a pronunciation is spoken with the right number of word timings, and the caption shows `kubectl`
- [x] Changing a pronunciation re-speaks only the Beats that use the word

## Comments

- 2026-11-30: Built. `voice.pronounce` maps a written word to plain words (`cube control`) or Kokoro phonemes between slashes (`/kjˈub kəntɹˈOl/`); empty is a check error. The `SpeakRequest` carries only the entries a Beat uses (`pronounce`), so the cache key changes only for those Beats. HeadTTS gets one speech/phonetic item per word, captioned as the written word, punctuation kept after the pronunciation. Real-engine test: test/voice-pronounce.test.ts.
- 2026-11-30: Merged into voice-narration.
