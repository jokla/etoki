# Components may draw pixels into a picture layer; 3D itself is a Plugin

SVG cannot show lit 3D, so the core gains one generic exception to [ADR 0002](0002-in-browser-svg-rendering.md): a picture layer, an area of the frame that a Component fills with pixels for a given time, composited with the SVG around it. A Component gives its picture as plain data, and a painter that only the browser loads turns that data into pixels: an async step gets the picture for a time ready (decoding a video frame is async), then drawing it is synchronous. The core knows nothing about 3D. three.js, 3D file loading and everything about Assemblies live in an optional Plugin ([ADR 0004](0004-plugins-outside-core.md)), so projects that do not use it pay nothing.

Footage uses the same picture layer and is a core Component, because recordings are useful in any explainer. It is also how cinematic 3D gets in: game engines cannot run inside a self-contained HTML file, so photorealistic work is rendered elsewhere (for example in Blender, driven from Python as an optional generator, [ADR 0003](0003-typescript-single-runtime.md)) and imported as Footage.

Exported files use software rendering by default, because its pixels do not depend on the machine's graphics card and the same Script must always export the same video. The GPU is an opt-in setting.

## Considered Options

- **Pass each 3D frame through SVG as an embedded image:** needs almost no core change, but encodes and decodes an image for every frame.
- **3D in the core:** simpler to wire up, but every project would carry three.js.

## Consequences

A quick WebGL test (20 lit objects at 1080p, not three.js) took about 80 ms per frame with 64k triangles and 350 ms with 1M in software, against about 3 ms on a desktop GPU. Software and GPU pixels differ, though each repeats exactly on the same machine. Pixels are not editable shapes, so Snapshots of a picture layer cannot be exported as editable SVG or Excalidraw shapes.

**Amendment (22 December 2026):** a Plugin may offer a sheet of a Model: pictures and a list of what is in it, so that the Director can write the Model and its Cues without guessing. The hook is generic: a `sheet` module named in the Plugin's manifest, run and cached like its `prepare` module and shown by `etoki parts`. The core still knows nothing about Assemblies; what is on the sheet is up to the Plugin.

**Amendment (23 December 2026):** drawing in software was not enough for the same video bytes. The drawn frames were identical, but Chromium's software H.264 encoder (OpenH264) cuts each frame into one slice per processor core, up to 8 at 1080p, and with 2 to 4 slices it moves their edges by how long each took to encode, so two renders on one machine could differ too. WebCodecs offers no setting for it. So a software render starts the page's process on one core, which is when Chromium counts them, and gives it all cores back before drawing: every frame is one slice. At 1080p this took the same time on 12 cores and about 15% longer on 4, and the file is about 8% smaller. It needs Linux and `taskset`; elsewhere `render` warns. Encoding with an H.264 encoder of our own in WebAssembly would work everywhere, but adds a dependency and is likely slower.
