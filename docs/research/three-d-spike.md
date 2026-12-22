# Spike: exploding 3D Assemblies and Footage

21 December 2026. Code: [spike/three-d](../../spike/three-d). Run with `npm run spike:three-d -- look|film|repeat|glass|footage` (`footage` needs FFmpeg to make its test clip).

**Question:** which libraries should Etoki use for 3D, and can 3D and imported video go into its videos repeatably, as [ADR 0006](../adr/0006-picture-layer-for-pixels.md) assumes?

**Answer:** three.js, occt-wasm for STEP import and replicad for Parts written as code. Yes, both are repeatable. Software rendering is slow: about 8× slower than real time for this film.

Measured on an 8-thread desktop with an RTX 5080, in Playwright's pinned headless Chromium, at 1920×1080.

## Renderers

The same camera GLB (31 shapes), one shadow light, 15 frames, including reading the pixels back. Babylon.js started from a slightly different angle and the lighting setups are not identical, so treat the speeds as approximate.

| | Licence | Page code, minified (gzip) | Software | GPU | Repeats exactly |
| --- | --- | --- | --- | --- | --- |
| **three.js 0.188** | MIT | **621 KB (156)** | 153–157 ms | 2.8 ms | Yes |
| Babylon.js 9.40 | Apache-2.0 | 3955 KB (930) | 121–125 ms | 3.7 ms | Yes |
| PlayCanvas 2.25 | MIT | 2070 KB (535) | 161–162 ms | 2.9 ms | Yes |

three.js wins on size, which counts because the Presentation embeds it, and on use (about 45 M npm downloads a week against 0.5 M and 0.2 M). Babylon.js was about 20% faster in software. Not tested: Filament (its npm package dates from August 2024) and model-viewer (a finished viewer, not an engine to drive frame by frame).

## CAD

| STEP import | occt-wasm 5.28 | occt-import-js 0.0.23 |
| --- | --- | --- |
| camera.step (2.3 MB) | 500–720 ms | 920 ms |
| as1-oc-214 (public CAx-IF test assembly) | 94–110 ms | 199 ms |
| Output | GLB, with names, colours and nesting | JSON meshes; a GLB must be written by hand |
| Repeats exactly | Yes, same GLB bytes | Not checked |
| Last release | December 2026 | December 2024 |

replicad 1.2 writes Parts well: the 31 shapes, with fillets, chamfers and named colours in the STEP file, are about 40 lines. Its own STEP import returns one shape, so it cannot be the importer. brepjs needs Node 24 (Etoki supports 22) and has had 20 major versions in ten months. manifold-3d and JSCAD work on meshes and were not tried.

Both CAD kernels are LGPL-2.1. They run only while preparing files and nothing of them ends up in the output.

**Risk:** occt-wasm began in March 2026 and has 85 GitHub stars. It sits behind one conversion step whose output is a cached GLB, so occt-import-js can replace it.

## Film

Nine seconds, 32,000 triangles: staged explosion, orbit, zoom, lighting and colour changes, refracting lenses, soft shadows, SVG labels.

| Check | Result |
| --- | --- |
| Software render | 259 ms per frame, encoding included: 70 s for the film |
| GPU render | 4.9 ms per frame, about 7× faster than real time |
| Refracting lenses | 253 ms per frame against 112 ms for plain see-through ones, in software |
| Repeatability | 24 of 24 frames identical in two browsers, one drawing them out of order |
| Size | 968 KB of page code with Mediabunny, 1.1 MB GLB |

## Shell

A follow-up check, in throwaway code: draw every triangle of the assembled camera in its own colour from many directions around it, and keep only the triangles whose colour turns up.

| Directions | Triangles kept, of 32,348 |
| --- | --- |
| 50 | 14,150 |
| 100 | 16,598 |
| 200 | 19,511 |
| 400 | 20,713 (64%) |

It took 2.4 s in software at 1024×1024. The camera is an unkind case, since most of its triangles are on the knurled ring and vents outside; CAD with dense insides should save more, but that is not measured. The count was still rising at 400 directions, so a fixed number is not enough. The check treated lenses as solid and so discarded the sensor behind them: see-through materials must not hide anything.

The same GLB holds 469 separate primitives for 31 shapes, because occt-wasm writes one per CAD face. They should be merged by Part and material.

## Footage

A 720p H.264 clip with B-frames and a keyframe every 3 s, its frame number written in the picture. Mediabunny's `CanvasSink` returned the exact frame 60 times of 60, in order and out of order, with identical pixels in two browsers, in about 15 ms per frame including hashing.

## Consequences

- Software rendering can stay the default, but a one-minute film like this takes about 8 minutes. Drafts need the GPU setting, and refraction should be a choice.
- The backdrop must be part of the 3D scene. Drawn behind it, lenses turn white.
- `view` on a Part must fade the Parts in front of it, or it shows the housing instead.
- Loading is asynchronous but drawing is not, so a Component needs a prepare step before its first frame.

The showcase that uses all of it, with its render time, sizes and Shell, is measured in [three-d-showcase.md](three-d-showcase.md). Large real CAD (a robot arm of half a million triangles), with and without Shell and on an emulated phone, is in [real-cad.md](real-cad.md).

Not covered: real phones, other browsers, audio in Footage, other video codecs, and GPUs other than this one.
