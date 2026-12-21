# 02: Marks, freezing and Footage checks

**What to build:** `marks`, `start` and `fit` params. `{clip play lid-off}` plays up to the Mark and freezes; `{clip play}` plays to the end. The Presentation and check use the right length for each `play`. Checks cover everything the spec lists for Footage.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Seam A: the clip time at any video time follows the Cues, and freezes on the Mark
- [ ] Seam A: every Beat ends on a frozen frame
- [ ] Check errors, each saying how to fix it: unknown Mark (with the closest one), playing past the Beat's end (by how much), an earlier Mark, a Mark outside the file, a missing file, a file that is not H.264 MP4
- [ ] `fit: contain` and `cover` place the picture correctly in an `area`
