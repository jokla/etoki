# 20: The showcase, and a real CAD file

**What to build:** The showcase explainer, "How a camera sees", about 50 s. Then the same treatment for a larger, openly licensed STEP assembly with dense insides, with and without Shell. Measure size, render time and phone behaviour, and adjust the 25 MB and 0.1% limits.

A colourful pinwheel spins in front of a camera, which a cable joins to a monitor. All of it is generated: Parts as code, and one clip of the pinwheel, rendered once, that plays on both the sensor and the monitor.

| Beat | On screen | Shows off |
| --- | --- | --- |
| The scene | Pinwheel, camera, cable, dark monitor | Materials, lighting |
| Open it | The camera comes apart, with labels | Explosion, labels |
| Follow the light | The room darkens; a beam passes through the lenses to the sensor | `dark`, `glass`, `glow`, views |
| Upside down | Close-up of the sensor: the pinwheel is on it, the wrong way up | Footage on a Part, `turn` |
| The signal | A pulse of colour runs along the cable | `colour`, views |
| The picture | The monitor lights up, the right way up, as the camera closes | Footage on a Part, `assemble` |

It can be built up as issues land: the first live version once 09 is done, the screens with 16.

**Blocked by:** 05, 12, 13, 14, 15, 16, 18, 19

**Status:** ready-for-human

- [x] The Director drafts the showcase from a short prompt
- [x] The showcase renders to every output, byte-identical twice
- [x] Triangles, HTML size and render time with and without Shell are added to the research note
- [ ] By hand: phone, Chrome and Firefox (recorded in Comments)
- [ ] The author approves the look

## Comments

### The Director's draft (showcase, first part)

The `director` skill was called with only this prompt:

> Make a 50-second explainer, "How a camera sees", in examples/how-a-camera-sees: a camera films a colourful spinning pinwheel, the light goes through its lenses onto the sensor upside down, and a cable carries the picture to a monitor that shows it the right way up. Everything should be generated (no real product), and it should show off what the 3D Plugin can do.

It had no author to approve its outline, so it went on with its own (three Chapters, the six Beats of the table above). It wrote the Parts as code (`assets/scene.ts`, with the wheel in `assets/pinwheel.ts`), the Model, the Script, and a second small project in `clip/` that renders the spinning pinwheel once (orbiting straight down on a 4-blade wheel), saved as `assets/pinwheel.mp4`. `etoki check` passed (44 s, voiced) and it looked at every Beat's settled frame. The draft is the first commit of this work, unchanged; what was wrong with it, and what changed, is in the next comment.

### What was wrong with the draft, and what changed

Contact sheets of the settled frames, draft and final, are with the rendered outputs. The draft checked clean but looked poor:

- **Too small, too dark.** A black camera and a black monitor on the dark theme's background, the camera a small part of a wide scene. Now the camera is drawn 1.7× its own millimetres, in `white-plastic` with a `brushed-aluminium` barrel, a brass button and a red recording light (`glow`, `{led colour red 0s}`); the cable is white, so its colour shows.
- **The explosion threw Parts across the scene.** With the pinwheel, monitor and cable `explode: false`, the automatic distances sent the sensor past the monitor and the lenses past the pinwheel. Now every camera Part has its own short `explode`: housing and barrel lift (`+y`), the back and the board slide back (`-x`), the lenses slide forward and come back (`{lenses assemble}`) before the light is shown, and the sensor and filter stay where the rays land.
- **The pinwheel was edge-on** from every view. It now faces the camera turned 35° towards the viewer, and the scene is seen from the front left.
- **The close-up of the sensor showed it edge-on.** `{sensor view}` keeps the side the camera is on; the Script now uses the Model's view, `{rig view sensor}`. The sensor's die is bevelled at the back (and the monitor's screen too) so that the face carrying the Footage is the largest flat one.
- **The cable close-up framed one length of cable** and nothing around it. It is now a whole-Assembly view from the front left, and the lengths stay lit once the pulse has run, so the settled frame shows the signal.
- **The monitor was blue (`screen`) from the start**, not dark. It is `black-plastic` until the clip plays on it.
- **Two rays** became four, crossing in the middle lens, so the inversion reads at a glance.
- The clip's orbit stands back at its start and end, so the wheel grows and shrinks; the Footage plays only its steady middle (`start: 1.4s`, Mark `spun: 6.6s`).

### Measured, and what the author must do (showcase)

- Rendered twice with every output (video, Chapter clips and posters, Presentation, subtitles, timeline, Snapshots): all 28 files byte-identical. After the Footage fix below, the video, Presentation, Snapshots, subtitles and timeline were rendered a third time and compared again (see the research note). Voiced with the local Kokoro model (`af_heart`, already on this machine).
- Numbers are in [docs/research/three-d-showcase.md](../../../docs/research/three-d-showcase.md), linked from the spike: 12,480 triangles, 3.2 MB HTML, 9 to 11 min of software drawing for 48.5 s of 1080p (0.1× real time), 16 s with `--gpu`. `keep: shell` removes nothing from Parts written as code; the third box stays open until the real CAD file is measured.
- **Bug fixed:** Footage made by Etoki (Constrained Baseline, full-range H.264) could not be decoded in a `--gpu` render (`EncodingError: Decoding error`); Footage is now always decoded in software. Test: `test/footage-gpu.test.ts` (skips itself without a graphics card).
- **Not fixed, for the Plugin:** no action spins a Part; an orbit stands back even when the camera only turns on the spot (looking straight down), so the clip's wheel breathes at its ends; a view frames one Part or the whole Assembly, never a group; `lens` reads as dark purple on a dark theme; `dark` turns white plastic tan; `etoki check` suggests `keep: shell` for Parts whose Shell would keep every triangle.
- **By hand, for the author:** open `how-a-camera-sees.html` on a phone, in Chrome and in Firefox; step through all six Beats, check the clip plays on the sensor (upside down) and on the monitor (right way up), turn the product by hand, and record the result here. Then approve the look, or say what to change. The author's 4K complaint (issue 13) is being worked on in another branch; this example did not touch the Plugin's drawing.

### The look, second pass (22 December 2026)

Looked at every Beat again before showing it to the author, who had called the earlier 3D cheap-looking:

- **Plugin bug fixed:** `{rig view monitor}` faded the monitor's frame to 12%, because one box around frame, neck and foot swallows the screen. Parts now carry `surface`, a few boxes that follow their surface (`plugins/3d/src/prepare/surface.ts`); sight and labels use them. A frame around the viewed Part stays, a closed case around it still fades, one open towards the viewer does not. Label lines no longer end in the empty middle of a Part.
- **Scene:** the cable is one smooth curve, the lenses sit in brass rims, the barrel has a ribbed focus ring, the pinwheel has six curved, folded blades, things stand closer together, the background is dark blue instead of near-black. The rays are bent by the lenses so that they land on the sensor (they overshot it).
- **Clip** made again from the new wheel, at 1024×576 (the size a Part's Footage is drawn at) instead of 640×360.
- **Left as it is:** in a close-up the picture ends in a straight edge above the caption band, as every Component does.
- The figures in the research note and the byte-identical check are from before this pass and have to be done again.

### The look, third pass (22 December 2026, after the author tried it)

The author: too little room around the opened camera, come closer to the pieces; camera, monitor and cable too white and flat.

- **Opening:** the housing lifts clear, the pieces stand further apart along the light's way, and the back cover draws cable and monitor along so that they stay joined. The camera comes closer to the row of pieces (`look` with a list of Parts, new in the Plugin).
- **Colour and light:** painted housing with cooling slots and an orange band, grey cable, dark monitor frame. The `studio` setup now lights more from the left and less from the front and all around, for every Assembly.
- **Plugin:** a picture fades out at edges inside the frame instead of being cut in a line above the captions (stills do not); in a close-up, labels go above and below a row of Parts instead of over its ends, and they keep to one side while the camera moves.

### The story, fourth pass (22 December 2026, after the author played it on a phone)

The author: it plays on the phone now; Parts fade out too abruptly while the camera moves; make the explanation short but technically more interesting; explain the infrared filter or drop it; show the sensor's RGB pattern.

- **Plugin:** Parts in the way fade in the first 65% of a camera move and come back in the last 65%, and any Part but the viewed one is gone before the camera flies through it. Parts with the material `glow` (light) are never in the way. The first version made an Assembly vanish after a view of `0s` with another move at the same moment; `test/footage-on-part-render.test.ts` caught it, and `test/assembly-views.test.ts` now does too.
- **Script:** eight Beats in four Chapters, 71 s. New: infrared stopped by the filter, the dive into the sensor down to its colour filters, a second Assembly of 40 pixels (`assets/pixels.ts`) with microlenses, Bayer filters and wells, charge, and the mosaic that turns into the picture on the monitor.
- **Footage:** `footage/make.mjs` makes `sensor.mp4` and `develop.mp4` from the pinwheel video with ffmpeg; twice the same bytes. The wipe on the monitor shows the finished picture, it does not run a real demosaicing.
- Played through on an emulated phone, also with a stalled voice and with a failing frame.

### Real CAD (second part): ElRobot, with and without Shell

- **File:** ElRobot, a robot arm by NormaCore, Apache-2.0: https://github.com/norma-core/norma-core/tree/main/hardware/elrobot (`STEP/ElRobot.stp`, 13,222,806 bytes, 530,296 triangles at medium detail). Not in the repository. The project (Models with attribution, a three-Beat Script: the whole arm with labels, shields, lids and boards off, a `view` of a servo) is in `out/cad/elrobot-project/` of the main checkout, ready to move under `examples/` if the author wants it (change the Plugin path in `etoki.yaml`; the STEP file has to be fetched, its licence allows redistribution with the notice). Settled frames of each Beat for keep all, Shell, and Shell with the servos named, and the Part sheet: `out/reference/elrobot/`.
- **Figures** are in [docs/research/real-cad.md](../../../docs/research/real-cad.md), linked from the spike: Shell 41% fewer triangles, prepare 6.5 s → 17 to 23 s, software video about 20% faster, `--gpu` 5.3 → 3.8 s, but the GLB 1.64 → 2.26 MB and the HTML 4.21 → 4.95 MB, because `rest` stores the repeated servos and screws each time. Every video, HTML and GLB came out byte-identical when repeated, including across a restart of the machine. Phones were emulated only (412×915, dpr 3, CPU 4×): 0.8 to 1.0 s to the first picture and 60 fps while turning on the desktop's card; 217 to 317 ms a frame with WebGL on the processor.
- **Limits, unchanged.** 25 MB is about sharing a file, and real CAD of half a million triangles made 4.2 to 5.0 MB; what hurts a phone is triangles on a weak graphics chip, and a number for that needs a real phone. 0.1%: a correct Shell of this file differs by 0.014% to 0.022%, no false warning, and an independent check from 936 views found nothing visible removed (only cameras standing inside a servo or a joint see a difference, which `check` forbids). It is a share of the Part's pixels, so in a large `rest` one missing screw head would stay under it; it guards against a failed search, not every small thing.
- **Fixed on the way, with tests:** a label fading out when no labelled Part can be seen stopped the render; patterns starting with `/` match only at the top of the file (every servo here holds a `Servo ST3215:1` and a screw named like the loose ones); the triangle figures and the sheet's hidden list are cut to fit (they ran to thousands of characters); "0.0× real time" and "in 0.00 s" for a Presentation-only render.
- **For later work (not fixed):**
  - `rest` loses repeat sharing; sharing repeated pieces inside one Part (or cutting `rest` per outermost name) would make the Shell smaller than keep all.
  - With `rest` as one Part, `view` fades the whole frame around the viewed Part and every screw, even with the surface boxes that came in meanwhile (Director notes say so); fading `rest` by piece would fix the look. Labels now agree with keep all.
  - Every Shell ran to the 256-direction cap: on CAD the 0.2% stopping rule never triggers, so the cap decides the time. Finding Parts inside Shells took 5.3 s, more than half of the Shell cost besides `rest`.
  - The Presentation's "fewer pixels while slow" never goes below the frame's size, so on a phone (canvas already smaller than 1920) it never acts.
  - The software slow warning only names refracting lenses; a 530k-triangle render at 0.1× real time gets no reason.
  - `etoki check` suggests `keep: shell` for the boards, which the Script moves out; whether their Shell would save anything was not measured (the showcase saw the same advice on Parts whose Shell keeps everything).
- **By hand, for the author:** look at `out/reference/elrobot/` of the main checkout (`/home/jokla/repos/etoki/out/`, not the worktree) (does the Shell version look right, is the servo Beat's fading acceptable), and try the Presentations (`out/cad/runs2/*-html-1/*.html`) on a real phone.

### The author on Shell (22 December 2026)

Keeping everything is fine; a smooth and fast experience matters more than the size of the file. So `keep: all` stays the default, and `keep: shell` is a choice for fewer triangles on weak graphics, not for a smaller file.

### Review of the whole branch, and the end of the work (22 December 2026)

- **Reviewed** against the repo's standards and against the spec. Five bugs, all fixed with tests: a long product seen from its end faded in a view of the whole; a Part the camera left jumped in opacity; Cues at the same moment ignored the written order; a hidden Part still counted as in the way; a Footage `play` at the very end of a Beat passed `check` and never played. Also fixed: labels end on a point of their Part (the robot arm's "Wrist camera" pointed beside it), stale docs, copied helpers. Left alone, as style only: the name `loadVoicedProject` and the parameters of the Component hooks.
- **Faster frames:** see [the research note](../../../docs/research/three-d-showcase.md); every frame is the same as before.
- **Rendered twice in software:** all 36 files are the same bytes.
- **By hand:** smooth on the author's phone. Chrome and Firefox on the desktop, and the approval of the look, are open.
- **Known and left:** no action spins a Part; stills lack the soft picture edge; `lens` reads dark on a dark theme; `dark` tans white plastic; the `keep: shell` advice goes by weight; the Part sheet has no view from behind; an `explode` with its own `distance` may overlap other Parts unreported; Safari is untested; a tiny Part inside another tiny one may get a label though it is hidden.
