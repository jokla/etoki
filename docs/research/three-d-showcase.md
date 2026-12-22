# The showcase: "How a camera sees"

21 December 2026. Example: [examples/how-a-camera-sees](../../examples/how-a-camera-sees). Follows the [3D spike](three-d-spike.md); issue 20, first part.

**Question:** what does a real explainer with every 3D feature cost to render and to ship, and does it repeat exactly?

**Answer:** 48.5 s of 1080p video took 9 to 11 minutes to draw in software (0.1× real time), all outputs 19 to 24 minutes, and every output came out byte-identical twice. The Presentation is 3.2 MB. Shell removes nothing here: Parts written as code have no hidden insides.

The figures are those of the first version of the example; it has changed since, and they will be measured again.

Measured on the 8-thread desktop of the spike, in Playwright's pinned headless Chromium, software rendering, voiced (Kokoro `af_heart`, from the cache). The machine was shared with another agent's work the whole time (load average 14 to 20), so the times are upper bounds.

## What it is

It now has eight Beats in four Chapters and two Assemblies: the scene (camera, pinwheel and monitor) and a few pixels of the sensor, enlarged. As measured, it had six Beats in three Chapters, 48.5 s, and one Assembly of 19 Parts written as code (12,480 triangles, a 119 KB GLB), with `white-plastic`, `black-plastic`, `brushed-aluminium`, `circuit-board`, `glass`, refracting `lens` and `glow`; the `studio` and `dark` lights; an explosion with its own directions; labels; six views; `colour` on six lengths of cable; and one video shown as Footage on two Parts (the sensor, turned 180°, and the monitor's screen).

That video (640×360, 8 s, 613 KB) was rendered by Etoki from a second, small project (now `footage/`) that orbits the same wheel from above. It took 27 s and repeats byte for byte.

## Cost

| | Shell off (`keep: all`) | Shell on (`keep: shell` for every Part) |
| --- | --- | --- |
| Triangles | 12,480 | 12,480 (nothing removed) |
| GLB | 119,236 B | the same bytes |
| Prepare | 1.1 s | 5.1 to 6.4 s |
| Presentation HTML | 3,200,148 B | 3,200,407 B (259 B more: each Part is marked a Shell) |
| Video, 1455 frames at 1920×1080 | 513 to 668 s (0.35 to 0.46 s a frame) | not rendered: same geometry |
| All outputs (video, clips, Presentation with stills, Snapshots, subtitles) | 18 min 49 s to 24 min 28 s | |

In the HTML: the Footage 817 KB as base64 (embedded once, though it plays on two Parts), the GLB 159 KB, the stills of six Beats, the voice, and the page code.

Where the time goes: the render warns that the refracting lenses can more than double a frame. The Chapter clips are drawn again rather than cut from the video, so "all outputs" is about twice the video.

With `--gpu` (RTX 5080) the same video took 15.9 s, 3.1× faster than real time: about 40× the software speed. It first failed: the card's decoder refused the video Etoki had made (`EncodingError: Decoding error`). Footage is now always decoded in software (`src/picture/footage.ts`, test `test/footage-gpu.test.ts`).

## Repeats exactly

Two full renders (all outputs), the second after preparing the Model again from scratch: all 28 files (video, three Chapter clips and posters, Presentation, subtitles, timeline, six Snapshots in SVG, PNG and Excalidraw) were the same bytes. The Footage, rendered again, was the same bytes as the one in the example.

## Shell

`etoki check` suggests `keep: shell` for the housing and the monitor, as the heaviest Parts never opened. With it, every Part keeps every triangle: code Parts are a few solids each, and everything of them can be seen from outside (the housing is open at the front and back). Preparing takes longer and the output is the same. Shell earns its keep only on CAD with real insides; the second part of issue 20 measures that on an open STEP assembly.

## What limits the look (for the Plugin)

- **Nothing turns by itself.** No action spins a Part, so the pinwheel stands still in the 3D scene; its spin exists only in the Footage.
- **An orbit stands back,** to keep the whole box in the picture, even when the camera looks straight down and turns on the spot. The wheel of the video shrinks for its first and last second, so `footage/make.mjs` takes a still from the middle and turns that.
- **A view of the whole Assembly counts hidden Parts too.** A view can also look at several Parts together (`look` with a list), such as the opened camera without the pinwheel and monitor.
- **`lens` on a dark theme** reads as dark purple discs (it refracts the dark backdrop, plus iridescence); the lenses are hard to see except when lit by the glowing rays.
- **`dark` turns white plastic tan** on its warm side, which looks like a different material.
- **`etoki check` suggests `keep: shell`** for the housing and monitor, whose Shells keep every triangle: the suggestion goes by weight, not by what a Shell would save.
- **One material per Part:** a recording light and a button on the housing had to be Parts of their own.
- The Plugin's resolution and look on 4K screens are being reworked in another branch; nothing here touched them.
