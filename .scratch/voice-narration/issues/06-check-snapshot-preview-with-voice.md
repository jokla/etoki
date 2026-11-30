# 06: check, snapshot and preview use the voice

**What to build:** In a voiced project, `etoki check`, `etoki snapshot` and `etoki preview` prepare the voice first (speaking only what is not cached) and use its timings. A Cue pushed outside its Beat by real speech is then caught. `check` prints each Beat's length so the Director can reason about pacing. `preview` re-speaks only edited Beats on reload and plays the voice in its Presentation.

**Blocked by:** 02, 04

**Status:** resolved

- [x] Seam A (fake engine): a Cue offset that fits the reading-speed estimate but not the voiced Beat is a check error naming the Cue
- [x] Seam B: `etoki check` on the narrated fixture prints Beat lengths that match `timeline.json`
- [x] Seam B: `etoki snapshot` settled frames come from the voiced timeline (same times as `render`)
- [x] Preview reloads after a narration edit, speaking only that Beat (checked by its log)

## Comments

- 2026-11-30: Built on branch `voice-06-commands`. `check`, `snapshot` and `preview` load through `loadVoicedProject` and print the `Spoke N Beats ...` line; `check` then lists `  <chapter> / <beat>: <length> s (spoken <s> s)` under `Beat lengths, spoken with <voice>:` (voiced projects only; reading-speed output unchanged). Preview keeps one render session for its lifetime, rebuilds the page only when the files change, skips `.etoki`, and embeds the voice. Tests: test/voice.test.ts (Seam A Cue), test/voice-commands.test.ts (Seam B check/snapshot, fixture voiced-commands), test/voice-preview.test.ts (fake engine, log).
- 2026-11-30: Merged into voice-narration.
