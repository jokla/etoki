# three.js draws Assemblies; occt-wasm imports STEP; replicad writes Parts as code

The 3D Plugin uses three.js to draw, occt-wasm to turn STEP files into GLB, and replicad for Parts written in TypeScript. All three were run against alternatives in the [3D spike](../research/three-d-spike.md). Everything meets at GLB: imported or generated, an Assembly is a cached GLB before it is drawn, so either CAD library can be replaced without touching the rest.

## Considered Options

- **Babylon.js, PlayCanvas:** comparable pictures and speed, but 3 to 6 times the code embedded in every Presentation.
- **occt-import-js:** older and widely used, but no release since December 2024, slower, and gives meshes rather than GLB. It is the fallback if occt-wasm is abandoned.
- **brepjs:** needs Node 24 and changes its major version about twice a month.
- **One CAD library for both jobs:** replicad imports STEP as a single shape, losing the Parts; occt-wasm has no high-level way to write them.

## Consequences

The CAD kernels are LGPL-2.1 and large (replicad's is about 49 MB unpacked), so they are optional installs, used only while preparing files and never shipped in output.

In between, glTF Transform and meshoptimizer (both MIT) read the GLB, and write it back merged and compressed. They too run only while preparing; three.js brings its own small decoder for the page.
