# 05: Pronunciations

**What to build:** `voice.pronounce` in `etoki.yaml` maps a word as written to what the voice should say, as plain words or as Kokoro phonemes. The word is sent to HeadTTS as a speech or phonetic item captioned as the written word, so it still counts as one word for Cues and captions. Matching ignores attached punctuation and is case-sensitive, so `MP4,` matches `MP4`. Each entry changes the cache key of the Beats that use it.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Seam A (fake engine): a pronounced word keeps one timing and its written text in captions and `timeline.json`; its punctuation stays attached
- [ ] Seam A: an empty pronunciation is a check error; an entry that no Script uses is fine
- [ ] Seam B (real engine): a Beat containing `kubectl` with a pronunciation is spoken with the right number of word timings, and the caption shows `kubectl`
- [ ] Changing a pronunciation re-speaks only the Beats that use the word

## Comments
