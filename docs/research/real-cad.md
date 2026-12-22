# Real CAD: a robot arm, with and without Shell

22 December 2026. Follows the [3D spike](three-d-spike.md) and [the showcase](three-d-showcase.md); issue 20, second part.

**Question:** what does a real, openly licensed STEP assembly with dense insides cost to prepare, render and ship, what does `keep: shell` save, and are the 25 MB and 0.1% limits right?

**Answer:** Half a million triangles make a 4.2 MB Presentation, a 1080p video at about 0.1× real time in software (5 s with `--gpu`), and a picture that a phone's graphics card turns at full speed. `keep: shell` on the Assembly removes 41% of the triangles and makes software drawing about 20% faster, but the file *larger* (repeated servos and screws stop sharing geometry) and changes what `view` fades. No visible surface was removed. Both limits stay as they are.

## The file

[ElRobot](https://github.com/norma-core/norma-core/tree/main/hardware/elrobot), a six-joint robot arm by NormaCore, Apache-2.0 (`hardware/elrobot/LICENSE` in that repository). File: `hardware/elrobot/STEP/ElRobot.stp`, 13,222,806 bytes, 34 products placed 157 times: seven servos inside 3D-printed joints with side shields, a gripper with a camera, and two enclosures with a circuit board in each. It is not in this repository. At the default `detail` it gives 530,296 triangles; the seven servos hold 189,000 of them, the 92 loose screws 135,000.

The project (Models, Script, scratch measuring scripts) was built outside the repository. The Part sheet (122 entries, 7 pages, 10 s) named everything needed: joints, shields, servos, enclosures, boards and the gripper's pieces. Parts: front and back shields (`explode` along ±z), the enclosure lids and the boards (`+y`), one servo, the gripper, its camera, the enclosures; everything else unclaimed. Script: three Beats, 18.3 s, no voice: the whole arm with three labels, the shields, lids and boards off with a label, a `view` of a servo with its label.

Three Models of the same Parts:

- **keep: all**: nothing removed; the unclaimed shapes are 114 Parts of their own.
- **Shell**: `keep: shell` on the Assembly, `keep: all` on the Parts that move (shields, lids, boards). The named Parts that only stay put are Shells of their own, and all unclaimed shapes are one Shell, `rest`.
- **Shell, servos named**: the same, with the six other servos named as Parts (`/Servo ST3215:1` and so on), so they are Shells that share one geometry.

## Figures

Measured on the spike's 8-thread desktop (RTX 5080), pinned headless Chromium, 1920×1080, 30 fps. The machine was shared with showcase renders throughout (load average 9 to 16), so times are ranges over runs.

| | keep: all | Shell | Shell, servos named |
| --- | --- | --- | --- |
| Triangles kept | 530,296 | 313,963 (41% fewer) | 399,573 (25% fewer) |
| Prepare (cold) | 6.3 to 6.8 s | 17.1 to 23.4 s | 18.8 to 21.7 s |
| Prepared GLB | 1,636,612 B | 2,261,020 B | 2,050,884 B |
| Presentation HTML | 4,215,301 B | 4,955,747 B | 4,695,899 B |
| Video, software (548 frames) | 192 to 439 s (0.35 to 0.80 s a frame) | 150 to 356 s | 168 to 186 s |
| Video, `--gpu` | 5.3 to 6.0 s | 3.8 to 4.2 s | 4.1 s |
| Same bytes again | video, HTML | video, HTML, GLB | video, HTML |
| Shell warning | | none (`rest` differs in 0.022%) | none (`rest` 0.014%) |

At similar load (9 to 15) the three took 192 to 198 s, 150 to 152 s and 168 to 186 s: the Shell draws about 20% faster. Every output was made twice at the final code and came out the same bytes (the servos variant's video at the code before the last change of light); renders made while showcase renders ran beside them (keep all 199 to 202 s, Shell 219 s) are left out of the ranges as disturbed; before the Plugin's last change (surface boxes for fading and labels) the videos had also come out the same across a restart of the machine.

**Triangles per Part** (Shell, before → after): `rest` 400,508 → 192,530; servo 26,991 → 18,664 (each of the seven when named); gripper 16,970 → 16,954; camera 5,956 → 5,944; enclosures 7,454 → 7,454. Shields (18,522), lids (2,702) and boards (51,193) keep everything. Most of what goes is inside the servos and the screws in their holes.

**Where the prepare time goes** (Shell, one instrumented run of 23.4 s): finding what can be seen, 9.0 s for five Shells (`rest` alone 6.6 s); the check from 24 new directions 0.75 s in all (`rest` 0.54 s); finding Parts inside Shells 5.3 s; reading the STEP file and everything else 8.1 s. Every Shell, even the camera's 5,956 triangles, ran to the cap of 256 directions: on CAD with many small faces each batch still finds more than 0.2% new triangles, so the cap, not the stopping rule, decides the time.

**In the HTML** (keep all → Shell): the GLB as base64 2.18 → 3.01 MB, the page code 0.99 MB, other data (timeline, Models, the Script) 0.84 → 0.78 MB, three stills 0.13 → 0.10 MB, font and style 0.07 MB.

**Why the Shell is larger:** in `keep: all` the seven servos and the screws are separate Parts and share geometry (17's repeats); in `rest` they are pieces of one Part and are stored each time, as issue 18 warned. Naming the servos gets part of it back (2.05 MB). Screws cannot be named one by one in reasonable Model text.

## Does the Shell look the same?

- **Geometry:** the 3D picture of the settled frames, without labels, differs in 0.010% (whole arm) and 0.006% (opened) of its pixels: single edge pixels. A separate check drew both prepared files (normals as colours, no light) from 26 directions at two distances around the whole arm and at two close distances around the servo, gripper, enclosures, base and elbow, closed, without shields, and without shields, lids and boards (936 views): 0.001% to 0.077% of drawn pixels differ, scattered single pixels along edges, nothing in a hole, through a gap between shields or behind a removed lid. Two close views differ widely (69% and 28%): their cameras stood inside a servo and inside a joint, where the Shell has rightly nothing to show; `check` refuses a camera inside a Shell.
- **What changes:** the servo Beat. `{servo view}` fades what stands around the servo, and with `rest` as one Part that is the whole frame of the arm and every screw (46% of the picture's pixels differ). With the servos named, the other servos stay solid (41%). The Director notes say so. Labels land where they do without Shell (0.40% of the whole frame differs, from one label's line); before the Plugin gave Parts surface boxes, `rest`'s single box moved every label's anchor (4%).

## Phones (emulated)

**This is emulation on the desktop, not a phone.** Pinned Chromium with a 412×915 CSS-pixel viewport, devicePixelRatio 3, touch, a phone user agent, and the CPU slowed 4× through CDP (`Emulation.setCPUThrottlingRate`). A finger turned the arm on every frame for 120 frames, sent from inside the page. The graphics cannot be slowed this way: with the desktop's card the figures are those of a fast phone GPU; with SwiftShader (WebGL on the processor) they are a pessimistic bound. The picture's canvas was 1236×695 pixels.

| | keep: all | Shell | Shell, servos named |
| --- | --- | --- | --- |
| Load to picture ready, card | 0.90 to 0.98 s | 0.77 to 0.82 s | 0.76 to 1.08 s |
| Frame while turning, card | 16.7 ms (the display's 60 Hz) | 16.7 ms | 16.7 ms |
| Load, SwiftShader | 1.52 to 1.60 s | 1.37 to 1.38 s | 1.42 to 1.70 s |
| Frame while turning, SwiftShader | 317 ms | 217 to 233 ms | 250 to 300 ms |
| JavaScript heap | 15 to 30 MB | 9 to 16 MB | 10 to 15 MB |
| Chromium, all processes | 675 to 731 MB | 669 to 713 MB | 666 to 712 MB |

Size is not what a phone feels; triangles are, and only on a weak graphics chip. A real phone in Chrome and Firefox is still to be tried by hand (issue 20).

Seen on the way: the Presentation draws a slow moving picture with fewer pixels, but never fewer than the frame's own (1920×1080). A phone's canvas (1236 wide) is already smaller, so on a phone that protection never acts.

## The limits

- **25 MB HTML warning: unchanged.** It is about sharing: mail and chat refuse larger files. Half a million triangles of real CAD made 4.2 to 4.9 MB (4.95 with Shell), mostly the GLB (meshopt-compressed, about 4 bytes a triangle as base64); reaching 25 MB from geometry would take some 6 million triangles, far past what a phone draws well. Lowering it would warn about the wrong thing; a phone limit would have to count triangles, and these measurements do not justify a number for that.
- **0.1% Shell difference: unchanged.** On this file a correct Shell differs by 0.014% to 0.022% (`rest`) and 0% (every smaller Part), so 0.1% leaves a margin of about five and gave no false warning; issue 18's test with too few directions lands above it. It is a share of the Part's pixels, so in a large `rest` a single screw head left out would stay under it: the warning is a safety net for a search that went wrong, not proof that every small thing is there.

## Changes made on the way

- A label fading out while the camera went to another Part stopped the video render (`layOut` with no labels).
- A pattern that begins with `/` matches only at the top of the file: in this file every servo holds a `Servo ST3215:1` and a screw named like the loose screws, so neither could be named before.
- The triangle figures list the Shells and the heaviest Parts (at most 12) and count the rest; the sheet's list of entries hidden from the front is written as ranges and cut to fit. Both ran to thousands of characters here.
- Render speed below 0.1× real time is written with two figures ("0.042×", not "0.0×"); a render without video says how long it took as a whole, not "0.00 s".
