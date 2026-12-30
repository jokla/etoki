# Is three.js with GLB still the right way to draw Assemblies?

23 December 2026. Code and raw results: [spike/3d-formats](https://github.com/jokla/etoki/tree/2c91b19/spike/3d-formats), no longer in the current files. Follows the [3D spike](three-d-spike.md) and [real CAD](real-cad.md), which chose between engines; this note questions the approach itself.

**Question:** of meshes, ray-marched shapes (SDFs), geometry made in the browser, voxels, splats, OpenUSD and streaming, which suits live 3D whose colours, materials and sizes change, on computers and phones? Did Etoki choose right?

**Answer:** Yes. Keep three.js's `WebGLRenderer`, prepared GLB with meshopt, and OpenCascade while preparing. Nothing measured beats it for Etoki, and most alternatives fail on software rendering, which exported files need. The spike did find three things to improve:

1. **Prepare the see-through shaders at load.** The first fade or xray compiles shaders in the middle of an animation. In the worst case, with every Part changing, the picture froze for about 0.5 and 1 s on a Pixel 7 Pro, and for 268 and 328 ms on an RTX 5080. After drawing one small frame of each beforehand, the first fade took no longer than any other. On the phone this adds about 2 s of work, so it should run after the first picture is up.
2. **Gzip the GLB inside the Presentation.** The robot arm's 2.18 MB becomes 1.12 MB, with nothing lost and no slower to open.
3. **If sizes should change live, add Manifold.** It rebuilds an exact Part in 30 ms (70 ms on the phone) and weighs about 190 KB compressed. OpenCascade needs 617 ms and about 5.1 MB.

**One phone so far,** a Pixel 7 Pro: it turns half a million triangles at 57 to 60 frames a second for three minutes. No iPhone was tried, and battery use was not measured. `node phone.mjs` makes the one-page test.

## What Etoki needs

| Need | What it rules out |
| --- | --- |
| The same Script gives the same bytes, drawn on the processor ([ADR 0006](../adr/0006-picture-layer-for-pixels.md)) | Whatever is slow without a graphics card |
| The Presentation is one HTML file that opens offline | Streaming, large runtimes, anything needing special server headers |
| Real CAD, with Parts that move, fade and change separately | Splats; one fused shape or grid |
| Sharp edges, and nine Styles with their own shaders ([ADR 0009](../adr/0009-styles-applied-by-the-engine.md)) | Coarse grids; engines with fixed materials |

A Script's sizes are known before anything is drawn. So a video never needs live geometry; only a presenter dragging a size by hand would.

## Comparison

"Measured" is this spike, on the machine below. Other phone entries come from published figures or are judgements, marked (j).

| | Change colour, material, texture | Change geometry | Phones | Size and start | Tools | For Etoki |
| --- | --- | --- | --- | --- | --- | --- |
| **1. Mesh: GLB + meshopt** | Excellent: no extra cost once compiled (measured) | Move and hide Parts; new shapes must be made elsewhere | Best: 57 to 60 fps with 530,000 triangles on a Pixel 7 Pro (measured); WebGL2, 97% of users | 0.3 to 1.6 MB, decoded in 1 to 9 ms (measured) | All engines | **Keep** |
| **2. Ray-marched SDF** | Good for plain colours; textures and Styles need new shaders | Excellent for sizes; a new structure recompiles, 0.4 to 5.9 s (measured) | Poor: 139 ms a frame with 50 solids on a Pixel 7 Pro, against 48 ms for the robot arm (measured, both too high) | A few KB | By hand; no CAD import | No |
| **3a. Manifold (WASM) to mesh** | As 1 | Good: 30 ms, exact (measured) | Good: 70 ms on a Pixel 7 Pro (measured); no WebGPU needed | About 190 KB | Any mesh engine | **If live sizes are wanted** |
| **3b. OpenCascade (WASM) to mesh** | As 1 | Exact, fillets, STEP; 617 ms (measured) | Too slow and large (j) | About 5.1 MB | replicad | **Keep, while preparing** |
| **3c. WebGPU compute to mesh** | As 1 | Fastest on a desktop: under 0.4 ms (measured); rounds edges | No faster than Manifold: 71 ms on a Pixel 7 Pro (measured) | A few KB | By hand | No |
| **4. Sparse voxels (NanoVDB)** | One material per cell, own shading | Easy to carve, hard to edit exactly | Bound by memory (j) | 12 to 20 MB at 1024 cells (computed) | Early WGSL ports | No |
| **5a. Gaussian splats** | Tint only; real relighting is research | Move or hide | 26 to 30 fps on 2023 flagships | 16 bytes a splat in memory | Spark; three.js; glTF standard | Later, for scanned places |
| **5b. OpenUSD** | Good, through its own runtime | Variants and overrides, not modelling | Heavy (j) | 3.4 to 5.5 MB runtime | Needle; needs isolation headers | At most as an import |
| **5c. Pixel streaming** | Anything | Anything | Light on the phone, needs a network | Nothing to load, a server each | Unreal and others | No: not a file |

## Recommendations

**(a) First of all fast on phones, with rich material changes:** GLB with meshopt, three.js `WebGLRenderer`, WebGL2. Put textures in KTX2 when there are any. Prepare every shader at load, then change uniforms and swap ready materials. For a plain product viewer without a story, `<model-viewer>` with `KHR_materials_variants` does this with no code. Etoki needs more: Parts, Cues and Styles.

**(b) First of all live sizes, with material changes:** the same renderer, with meshes from Manifold in a Web Worker. Keep the source as parameters and operations, and show the last mesh until the next is ready. Use OpenCascade where fillets or STEP matter, on release of the slider or beforehand. Add WebGPU compute only for soft, organic shapes, with a fallback.

**For Etoki:** it is case (a), and already built that way. In order of worth:

1. Prepare shaders (above), after the first picture is up, and only for what the Script uses. The change is in `plugins/3d/src/draw`.
2. Run the phone test on an iPhone and a mid-range Android phone, as the Pixel 7 Pro was a flagship.
3. Gzip the GLB in the Presentation. This matters for files sent by mail; a web server may compress anyway.
4. A `material` action, so that a Cue changes a Part's finish as `colour` changes its colour. Swapping ready materials cost nothing measurable.
5. Sizes in a Script ("make the housing wider"): make each named size with replicad while preparing, and store them as meshes. No kernel ships and exports stay repeatable. Add Manifold only if presenters should drag sizes themselves.

**Look at WebGPU again** when three.js closes [issue 30560](https://github.com/mrdoob/three.js/issues/30560), when it is as fast in software, or when Etoki needs compute. The move also means rewriting shaders: five of the Plugin's drawing files use `onBeforeCompile` or `ShaderMaterial`, and three.js's WebGPU build ignores the first and rejects the second.

## Measurements

Ryzen 9 9950X3D, RTX 5080, Etoki's pinned headless Chromium 159, 1920×1080 unless stated. "Software" is SwiftShader. Two Assemblies: *camera* (31,165 triangles, 44 pieces) and *arm* (530,296 triangles, 132 pieces). Frame times are averages over many frames that the card had finished.

### Renderers

| ms a frame | camera, GPU | arm, GPU | camera, software | arm, software |
| --- | --- | --- | --- | --- |
| **WebGLRenderer** (Etoki) | 0.09 | 0.26 | **36 to 40** | **219 to 229** |
| WebGPURenderer | 0.21 | 0.25 | 146 to 149 | 331 to 335 |
| WebGPURenderer on WebGL2 | 0.07 | 0.19 | 139 to 140 | 305 to 317 |

- All repeat exactly in two browsers, but each renderer gives different pixels.
- Page code: 663 KB for WebGL, 942 KB for WebGPU (gzip 167 and 258 KB).
- On a card both are far faster than needed. Software rendering decides it: WebGPU takes 1.5 to 4 times as long.
- With Etoki's present browser flags (`--disable-gpu`) WebGPU in software crashed. It ran with others, which are in `run.mjs`.
- Others report WebGPURenderer about twice as slow on the processor with 4,000 meshes. Etoki's Assemblies have too few pieces to show it.

### Changing the look

The frame that shows the change, *camera*, WebGLRenderer on the GPU. An unchanged frame took 0.5 ms.

| Change on all 44 pieces | ms |
| --- | --- |
| Colour, roughness, metalness | 0.3 |
| Swap between two loaded textures (1024²) | 0.4 |
| A new texture | 1.1 |
| The first texture ever (new shader) | 17 to 82 |
| A new kind of material (new shader) | 7 to 37 |
| Swap between ready materials, as `KHR_materials_variants` does | 0.3 |

The lower shader times had the driver's cache to help. `compileAsync` alone did not remove the wait: the first frame drawn after it still took 6 ms, and in software 104 ms against 42. Drawing one frame did.

### Etoki's own Plugin

The Plugin's real code, 1280×720, no shader cache. All Parts fade together, which is the worst case.

| ms | camera now | camera prepared | arm now | arm prepared |
| --- | --- | --- | --- | --- |
| First frame | 778 | 4 | 223 | 3 |
| First fade | 268 | 2.5 | 99 | 5 |
| First xray | 328 | 5.6 | 110 | 7 |
| Preparing, at load | none | 1382 | none | 447 |

The camera's preparation replaces a first frame of 778 ms, so loading takes about 0.6 s longer. It could also run after the first picture is up.

**In finished Presentations** only some Parts fade, so it shows less. Frames over 50 ms while stepping through:

| Presentation | Frames over 50 ms |
| --- | --- |
| how-a-camera-sees | 55 and 78 ms |
| smart-camera (styled) | 97, 80 and 331 ms |
| robot arm | none |

Shaders were linked in or just before most of these, but the cause of the 331 ms frame was not isolated. Slower machines should be worse.

### A real phone

Pixel 7 Pro (Mali-G710), in the Claude app's web view (Chrome 159), 1280×720. Two runs, on 23 December 2026.

**Three minutes of the robot arm turning** (530,296 triangles, a shadow, the page's limit is 60): 60 frames a second for the first 70 s, then 57 to 59, with one stretch of ten seconds at 43. So it slows by about 3% as it warms up. What caused the dip is not known.

| | Pixel 7 Pro | Desktop |
| --- | --- | --- |
| First fade, *camera*, all Parts | **593 and 457 ms** | 268 ms |
| First xray, *camera*, all Parts | **1,099 and 813 ms** | 328 ms |
| First fade, prepared | 52 and 40 ms | 2.5 ms |
| First xray, prepared | 72 ms | 5.6 ms |
| Later fades and xrays, for comparison | 40 to 68 ms | 2 to 6 ms |
| Preparing | 2,776 ms, in place of a first frame of 802 ms | 1,382 ms, in place of 778 ms |
| New size: Manifold | 70 and 71 ms | 30 ms |
| New size: grid of 64, processor | 77 and 76 ms | 28 ms |
| New size: grid of 128, WebGPU | 71 and 73 ms | 0.25 ms |

- Preparing removes the freeze: a prepared first fade takes as long as any later one. It costs about 2 s more on this phone, too long to wait for at load.
- WebGPU compute loses its lead on the phone. Manifold is as quick there, exact, and works without WebGPU.

**One frame, waiting for the chip after each:** *camera* 15 ms, *arm* 48 ms, 11 marched solids 22 ms, 50 marched solids 139 ms. Use these only to compare with each other. They are too high, as waiting keeps the phone from working ahead: the arm at "48 ms" runs at 57 to 60 frames a second on screen. The same goes for the fades above. Even so, one marched Part of 50 solids costs three times as much as the whole arm.

The page's first version drew many frames before it waited and gave 2.2 ms for those 50 solids. Such chips can leave out frames that the next one covers. Those figures were thrown away. On the desktop, waiting adds a steady 0.2 ms or so, so the desktop's figures stand.

### One Part, new sizes

An enclosure with 40 vents and four screw bosses, 50 solids. "Slowed" is a processor four times slower, as a stand-in for a phone's; the Pixel turned out quicker than that.

| | Ready | New size | Slowed | Triangles | Edges |
| --- | --- | --- | --- | --- | --- |
| **Manifold** | 53 ms | **30 ms** | 119 ms | 6,716 | Sharp |
| OpenCascade (replicad) | 866 ms | 617 ms | 2,487 ms | 12,796 | Sharp |
| Grid of 64, processor | none | 28 ms | 110 ms | 20,372 | Rounded, vents damaged |
| Grid of 128, processor | none | 190 ms | | 89,924 | Rounded |
| Grid of 128, WebGPU | 84 ms | 0.25 ms | | 89,924 | Rounded |
| Grid of 256, WebGPU | 85 ms | 0.38 ms | | 371,096 | Slightly rounded |

![The same Part made in six ways](images/3d-formats-one-part.jpg)

The grids use plain surface nets. Dual contouring keeps edges better and was not tried.

### Ray marching against a mesh

The same enclosure with more or fewer vents, without shadows.

| Solids | Compile | Marched, GPU | Mesh, GPU | Marched, software (960×540) | Mesh, software (960×540) |
| --- | --- | --- | --- | --- | --- |
| 11 | 58 ms | 0.18 ms | 0.02 ms | 14 ms | 5 ms |
| 50 | 358 ms | 1.3 ms | 0.02 ms | 97 ms | 7 ms |
| 170 | 3,811 ms | 13.7 ms | 0.02 ms | not run | not run |

The cost grows with solids times pixels; a mesh's hardly grows. This marcher is plain: skipping empty tiles would help much, at the price of a real engine to maintain. Every pixel working this hard is also what heats a phone (j).

### Compression

| *arm* | File | gzip | brotli | Decode, first | Slowed |
| --- | --- | --- | --- | --- | --- |
| Plain floats | 6.72 MB | 2.22 MB | 1.17 MB | 7 ms | 31 ms |
| **meshopt, as Etoki writes it** | 1.64 MB | 0.84 MB | 0.64 MB | 9 ms | 32 ms |
| meshopt, 8-bit normals | 1.23 MB | 0.60 MB | 0.51 MB | 9 ms | 34 ms |
| Draco | 1.66 MB | 1.08 MB | 0.58 MB | 40 ms | 55 ms |

- Draco is smaller only for *camera* (132 against 287 KB). It decodes slower and needs 59 KB more code (brotli).
- 8-bit normals show as bands on polished metal, as `write.ts` already says.
- In the HTML, the arm's GLB takes 2.18 MB as base64 and opens in 10.9 ms. Gzipped first, it takes 1.12 MB and 8.3 ms.

### Voxels

Computed, not drawn: bricks of 8³ cells around the surface, 8 bits a cell, as NanoVDB stores them.

| Cells along the longest side | 512 | 1024 | 2048 |
| --- | --- | --- | --- |
| camera (GLB: 0.29 MB) | 2.7 MB | 12.5 MB | 57.9 MB |
| arm (GLB: 1.64 MB) | 4.0 MB | 20.2 MB | 101.4 MB |

This is distance only, without materials. Voxels suit smoke, scans and simulation, not CAD.

## What others report

- **WebGPU reach** (November 2026): 88% of users against 97% for WebGL2. Safari has it from iOS 26. Chrome on Android needs Android 12, or 16 on Imagination chips, and Samsung's Xclipse chips are not covered. Firefox on Android does not have it. [caniuse](https://caniuse.com/webgpu), [status wiki](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status)
- **three.js:** WebGLRenderer still gets fixes and features in [r188](https://github.com/mrdoob/three.js/releases/tag/r188), and no notice says it will go. Some effects now exist only for WebGPURenderer ([migration guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide)). The 4,000-mesh comparison is [one user's test](https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904).
- **glTF:** `KHR_materials_variants` and `KHR_gaussian_splatting` are [ratified](https://github.com/KhronosGroup/glTF/blob/main/extensions/README.md). `<model-viewer>` [supports variants directly](https://modelviewer.dev/examples/scenegraph/); three.js needs a plugin, which React Three Fiber should be able to use, as it is built on three.js. For Babylon.js this was not confirmed. Etoki drops variants while preparing; reading them as named materials is a possible extra.
- **Splats:** a scene of 1.06 million took 33.6 ms a frame on a Snapdragon 8 Gen 3 phone, 38.5 ms on an iPhone 15 Pro Max and 105 ms on a Snapdragon 865 ([WebSplatter](https://arxiv.org/html/2602.03207v1)). True relighting reached [37 fps on an RTX 4090](https://arxiv.org/html/2504.01358v1) at 960×540.
- **OpenUSD:** [Needle's build](https://github.com/needle-tools/usd-viewer/blob/main/usd-wasm/README.md) is 3.35 or 5.49 MB (brotli) and needs cross-origin isolation, which a file opened from disk cannot have.
- **NanoVDB:** [a WGSL port](https://github.com/emcfarlane/webgpu-nanovdb) exists, with no speed figures.
- **Fidget,** a fast SDF kernel, has [no JIT in the browser](https://github.com/mkeeter/fidget) and publishes no browser speeds.
- **Pixel streaming:** vendors list about [$4 to $6.60 an hour for each session](https://fr.zerolight.com/omnistream). No independent latency figures were found.
- **Radiance fields (NeRF)** were not looked at separately: splats have the same limits on editing and draw faster (j).

## Limits

- One very fast desktop. Its GPU times rank the approaches; they do not predict a phone.
- One phone, a flagship of 2022. Battery use and temperature were not measured, only whether it slowed down.
- Safari and Firefox were not run.
- Splats, OpenUSD, voxel drawing and streaming were judged from sources, not tried.
- The marcher's lighting is simpler than three.js's, which favours it.

## Run it

```bash
git checkout 2c91b19 && cd spike/3d-formats && npm install
```

Put `camera.glb` and `arm.glb` in `out/assets` (see the top of `run.mjs`), then for example:

```bash
npm run spike -- renderers software
```
