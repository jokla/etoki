# 10: Views, orbit and a clear line of sight

**What to build:** Named `views` in the Model, a view on any Part, and `orbit`. Looking at a Part fades what stands between it and the camera. Moves are smooth and start from wherever the camera is.

**Blocked by:** 08

**Status:** resolved

- [x] Seam A: the camera at any time follows the Cues, with no jumps
- [x] Seam A: a viewed Part fills a sensible share of the area, also in a small `area`
- [x] Seam B: a Part behind another one is visible once viewed, and the front one returns afterwards
- [x] An unknown view is an error with the closest name

## Comments

**21 December 2026.** Done, together with issue 09's explosion.

- **Cues:** `{device view front}`, `{device view}` (back to the start), `{motor view}`, `{device orbit [left|right] [quarter|half|full]}`. A view takes 1 s and a full orbit 8 s unless the Cue says otherwise.
- **`views`** in the Model: `from` is a direction, required; `look` is a Part, optional. The distance always follows from the size of what is shown. A `look` at an unknown Part is an error.
- **Which side:** `view` on a Part keeps the side the camera was told to be on, even if it had not got there yet, so a settled frame never depends on how fast the words are spoken. The movement itself starts from where the camera is.
- **What is shown is followed** at every moment: an open Assembly stays in the picture, and a viewed Part is followed as it moves.
- **Way of the camera:** on a far turn it stands back, clear of the product; otherwise only if the direct way leads through a Part. It can end up inside a Part that is around the viewed one, which is then faded (issue 18: that is the check error on a Shell).
- **In front** is judged by the boxes around Parts. Nothing fades while less than 30% of the viewed Part is hidden. An L-shaped or ring-shaped Part can so fade although one could see past it. Only the side where the camera comes to rest counts, so during an orbit a Part can pass in front unfaded.
- The fade leaves 12%. Those numbers and the lengths are first choices, to be judged in issue 20.
