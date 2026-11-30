# 10: `etoki preview` with live reload

**What to build:** `etoki preview <script>` serves the Presentation locally, reloads when the Script, a Model or a local Plugin is saved, and shows which Beat and Cue are current so the author can find the line to edit. Problems found on reload are shown in the page and the terminal instead of crashing.

**Blocked by:** 09

**Status:** resolved

- [x] Seam B: preview starts, serves the page, and after the Script file changes the served content reflects the change
- [x] A Script with a problem shows the check messages in the page instead of a blank screen
- [x] Current Beat id and Cue are visible in the page

## Comments

- 2026-11-30: Built and merged on month-one-captioned-explainer (all acceptance criteria met; tests pass).
