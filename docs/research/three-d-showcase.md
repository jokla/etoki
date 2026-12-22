# The showcase: "How a camera sees"

21 and 22 December 2026. Example: [examples/how-a-camera-sees](../../examples/how-a-camera-sees). Follows the [3D spike](three-d-spike.md); issue 20, first part.

**Question:** what does a real explainer with every 3D feature cost to render and to ship, and does it repeat exactly?

**Answer:** 71 s of 1080p video take 8 minutes to draw in software (0.1× real time) and 26 s with `--gpu`; all outputs together take 16.5 minutes in software, and every one comes out byte-identical twice. The Presentation is 7.0 MB and plays smoothly on the author's phone. Shell removes nothing here: Parts written as code have no hidden insides.

Measured on 22 December 2026 on the 8-thread desktop of the spike (RTX 5080), in Playwright's pinned headless Chromium, voiced (Kokoro `af_heart`, from the cache).

## What it is

Eight Beats in four Chapters, 71 s, and two Assemblies written as code: the scene (camera, pinwheel and monitor; 23,573 triangles) and 40 pixels of the sensor, enlarged (32,664 triangles). They use painted, metal, `circuit-board`, `glass`, refracting `lens` and `glow` materials, the `studio` and `dark` lights, explosions with their own directions, labels, views of one and of several Parts, and `colour` on six lengths of cable. Two videos are shown as Footage on Parts: `sensor.mp4` on the sensor, turned 180°, and `develop.mp4` on the monitor's screen.

Both are made by `footage/make.mjs` with ffmpeg from a third, which Etoki renders from a second, small project in `footage/`. Made again, they are the same bytes.

Later on 22 December the image sensor got its ceramic frame, contacts and legs, on a fuller circuit board, and the `image-sensor` material: the scene now has 31,165 triangles, and the narration is a few seconds longer. The costs below were measured before that.

## Cost

| | |
| --- | --- |
| Video in software, 2129 frames at 1920×1080 | 483 s (0.23 s a frame) |
| Video with `--gpu` | 26 s (2.7× faster than real time) |
| All outputs in software (video, Chapter clips, Presentation with stills, Snapshots, subtitles) | 16 min 29 s |
| Presentation HTML | 7,013,030 B |
| Video | 25,379,407 B |

The render warns that the refracting lenses can more than double a frame. The Chapter clips are drawn again rather than cut from the video, so "all outputs" is about twice the video.

**What a frame costs before it is drawn** (camera, positions, fading, labels), which the Presentation pays on the phone: during camera moves 8 ms on the desktop for this example, and 18 ms for the robot arm of [the real CAD note](real-cad.md) with all Parts kept. The way of a move and what stands in front of the viewed Part were worked out again in every frame. They are now kept by the Cue that asks for them: 1 ms and 2 ms, with every frame the same as before. One frame of about 20 ms is left, at the cut back to the whole scene, where nothing moves yet.

The first version, one Assembly and one video (48.5 s, 12,480 triangles, 3.2 MB), took 9 to 11 minutes for the video while other work ran on the machine. Its first `--gpu` render failed: the card's decoder refused the video Etoki had made (`EncodingError: Decoding error`). Footage is now always decoded in software (`src/picture/footage.ts`, test `test/footage-gpu.test.ts`).

## Repeats exactly

Two full software renders, one after the other: all 36 files (video, four Chapter clips and posters, Presentation, subtitles, timeline, eight Snapshots in SVG, PNG and Excalidraw) are the same bytes.

## Shell

Measured on the first version. `etoki check` suggests `keep: shell` for the housing and the monitor, as the heaviest Parts never opened. With it, every Part keeps every triangle: code Parts are a few solids each, and everything of them can be seen from outside (the housing is open at the front and back). Preparing takes longer and the output is the same. Shell earns its keep only on CAD with real insides; [the real CAD note](real-cad.md) measures that on an open STEP assembly.

## What limits the look (for the Plugin)

- **Nothing turns by itself.** No action spins a Part, so the pinwheel stands still in the 3D scene; its spin exists only in the Footage.
- **An orbit stands back,** to keep the whole box in the picture, even when the camera looks straight down and turns on the spot. The wheel of the video shrinks for its first and last second, so `footage/make.mjs` takes a still from the middle and turns that.
- **A view of the whole Assembly counts hidden Parts too.** A view can also look at several Parts together (`look` with a list), such as the opened camera without the pinwheel and monitor.
- **`lens` on a dark theme** reads as dark purple discs (it refracts the dark backdrop, plus iridescence); the lenses are hard to see except when lit by the glowing rays.
- **`dark` turns white plastic tan** on its warm side, which looks like a different material.
- **`etoki check` suggests `keep: shell`** for the housing and monitor, whose Shells keep every triangle: the suggestion goes by weight, not by what a Shell would save.
- **One material per Part:** a recording light and a button on the housing had to be Parts of their own.
