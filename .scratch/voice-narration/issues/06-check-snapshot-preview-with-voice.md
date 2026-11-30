# 06: check, snapshot and preview use the voice

**What to build:** In a voiced project, `etoki check`, `etoki snapshot` and `etoki preview` prepare the voice first (speaking only what is not cached) and use its timings. A Cue pushed outside its Beat by real speech is then caught. `check` prints each Beat's length so the Director can reason about pacing. `preview` re-speaks only edited Beats on reload and plays the voice in its Presentation.

**Blocked by:** 02, 04

**Status:** ready-for-agent

- [ ] Seam A (fake engine): a Cue offset that fits the reading-speed estimate but not the voiced Beat is a check error naming the Cue
- [ ] Seam B: `etoki check` on the narrated fixture prints Beat lengths that match `timeline.json`
- [ ] Seam B: `etoki snapshot` settled frames come from the voiced timeline (same times as `render`)
- [ ] Preview reloads after a narration edit, speaking only that Beat (checked by its log)

## Comments
