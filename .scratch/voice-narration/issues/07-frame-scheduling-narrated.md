# 07: The frame-scheduling explainer, narrated end to end

**What to build:** Turn on the voice in the frame-scheduling example, add pronunciations where the voice gets words wrong, and render every output narrated. Update the Director notes with the voice section from the spec (pronunciations, speech sets Beat length, the Director cannot hear the voice so it asks the author to listen), and the README and PLAN where they describe voice.

**Blocked by:** 03, 04, 05, 06

**Status:** resolved

- [x] Seam B: the example renders with voice; video and clips have audio of matching length; two renders are byte-identical
- [x] `etoki notes` includes the voice section
- [x] By hand: listen to the full video for mispronunciations and for Cues that land early or late; fix them in `etoki.yaml` or the Script (recorded in Comments)

## Comments
- 2026-11-30: Built on branch `voice-07-example`. Example `etoki.yaml` has `voice` (af_heart) with one pronunciation, `GPU: gee pee you`, because the voice may read an initialism as a word. No other pronunciations: I cannot hear the voice. No Script changes; `etoki check` passes (Beat lengths 5.3 s to 10.5 s, 65 s in all). `.etoki/` is git-ignored; committing the cache stays optional. test/frame-scheduling.test.ts now reads timings from the rendered `timeline.json`, checks the voice as timing source, AAC audio in the video and each Chapter clip, and skips with a hint without the model. The `etoki notes` voice section is in src/project/notes.ts (test in test/cli.test.ts); Director skill and PLAN.md updated. There is no README in the repo, so none was changed. The listening check is left for the human.
- 2026-11-30: Merged into voice-narration. Only the listening pass remains, hence ready-for-human. Candidates: "anonymizer" (out of dictionary), "GPU" (pronounced as "gee pee you").
- 2026-12-01: Listening pass done by the author: no mispronunciations or mistimed Cues needing a fix. Resolved.
