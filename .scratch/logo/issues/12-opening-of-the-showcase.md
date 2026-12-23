# 12: The opening of the showcase

**What to build:** `examples/what-is-etoki`, a new project with one Chapter of one or two Beats: the closed logo, its opening on a Cue, and the settled word, spoken by the local voice. To start from, for the author to change: "Etoki takes a hard idea, *(it opens)* and opens it up."

**Blocked by:** 11

**Status:** resolved

- [x] It is drafted with the Director, from the author's original `what-is-etoki` Script for tone and subject, and nothing from the version with the riddle logo
- [x] It has a style file with the logo's colours, and the opening also renders with that one line changed to any other Style
- [x] The first frame is the icon, still, long enough to be seen; the last is the word, settled, with a Snapshot
- [x] The opening is a Chapter of its own, so that its clip can be used as Footage elsewhere; tried once in a project without the 3D Plugin
- [ ] Every output renders, the video to the same bytes twice, and `etoki check` has nothing to say
- [x] `SOURCES.md` and the README of the example say what it was made from and that more is to come

The logo is in this example only: its GLB, Model and style file are not in the package, and nothing in `etoki init`, the Director's skill or the engine puts it into other explainers.

## Answer

**23 December 2026.** [`examples/what-is-etoki`](../../../examples/what-is-etoki), 9.0 s, one Chapter of two Beats: the still icon (3.7 s), so that a presenter can stop on it, and the opening (5.3 s).

> Some ideas are hard to describe. *(it opens)* Open them up, piece by piece, with Etoki.

"Etoki" is spoken 2 s after the Cue, as the letters come together. The word is settled 1.7 s before the Beat ends. Three others were timed with the voice; all leave the opening its time:

| Narration | |
| --- | --- |
| Etoki takes a hard idea, *(it opens)* and opens it up. | the ticket's; the voice is done 1.9 s before the word is |
| Some things are easier to show than to describe. *(it opens)* So open them up, with Etoki. | the original's sentence, but the name comes too early |
| Some things are easier to show than to describe. *(it opens)* Etoki opens them up, so that you can see inside. | the longest; the name comes before the word can be read |

**What ticket 11 saw**

- **The closed icon was large and shrank: solved in the Script.** `{logo focus 0s}` shows the stage from further away, for `focus` leaves room around the whole instance, and `{all focus 0.7s -0.1s}` comes back while the camera stands back. The submarine now keeps its size within about a tenth.
- **The ball was pale: nearly solved in the style file.** Its light side is now a clear pink instead of salmon. A little shading stays when it is closed, for a Style shades every Part alike. The sides of the letters are darker for the same reason. `{ball colour accent}` would make it flat, but in `blueprint` and others the accent is not the colour of the ball. `logo/style.yaml` itself is unchanged.

**Looked at:** the video at 15 and 30 frames a second; stills in all nine Styles, and the motion in `papercut`, `aurora` and `blueprint`; the Presentation on a desktop, an upright phone and a phone on its side, also stepping back. A Beat that closes the logo was tried in a copy, not here: it ends on the icon without a jump. The clip plays as Footage in a project without the 3D Plugin.

**Not met to the letter:** `etoki check` finds no problems, but still suggests installing the 3D Plugin by name, as in every example with a path into this repo (CONTRIBUTING.md says that is as it should be).

Nobody has listened to the voice yet.

## Comments
