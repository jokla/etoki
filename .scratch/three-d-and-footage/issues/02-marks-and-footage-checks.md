# 02: Marks, freezing and Footage checks

**What to build:** `marks`, `start` and `fit` params. `{clip play lid-off}` plays up to the Mark and freezes; `{clip play}` plays to the end. The Presentation and check use the right length for each `play`. Checks cover everything the spec lists for Footage.

**Blocked by:** 01

**Status:** resolved

- [x] Seam A: the clip time at any video time follows the Cues, and freezes on the Mark
- [x] Seam A: every Beat ends on a frozen frame
- [x] Check errors, each saying how to fix it: unknown Mark (with the closest one), playing past the Beat's end (by how much), an earlier Mark, a Mark outside the file, a missing file, a file that is not H.264 MP4
- [x] `fit: contain` and `cover` place the picture correctly in an `area`

## Comments

Built. The file's length comes from its index alone (`src/project/mp4.ts`), so `check` needs no browser. It matched Mediabunny on a trimmed, a delayed, a fast-start and a `.mov` file.

- **"Past the Beat's end" is measured to the settled frame**, half a frame earlier, so the frozen frame is the one shown. The message gives the `hold` to add; a test checks that adding it is enough.
- **A play that interrupts another** carries on from where the video stands.
- **Fragmented MP4s are refused**, with the command to convert them: their length is not in the index.
- `Component.check` is new: checks that need the whole Script, such as Cues against earlier ones. `Component.cueLength` now also gets the earlier Cues.
