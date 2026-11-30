# 03: `etoki check` catches every Cue and layout problem

**What to build:** `etoki check <script>` loads the whole project and reports every problem at once, each with its location and how to fix it: unknown Cue target, action not supported by the target, ambiguous bare id (asks for `instance.element`), Cue pushed outside its Beat, content overlapping the caption band, plus existing schema and timing problems. Any problem exits non-zero. Messages are written so the Director can act on them.

**Blocked by:** 02

**Status:** resolved

- [x] Each problem type above has a Seam A or loader-level test with a fixture that triggers it and asserts the message
- [x] A project with several problems lists all of them in one run
- [x] Seam B: `etoki check` exits 0 on a valid project and non-zero with the expected messages on a broken one
- [x] `etoki render` refuses to render a project that fails the check and prints the same messages

## Comments

- 2026-11-30: Built and merged on month-one-captioned-explainer (all acceptance criteria met; tests pass).
