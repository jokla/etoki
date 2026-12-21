# 17: STEP import

**What to build:** `file: device.step` is converted in the prepare step with occt-wasm, keeping names, nesting, colours and repeated Parts. A setting trades detail for size, with a default relative to the Assembly's size. occt-wasm is an optional dependency.

**Blocked by:** 08

**Status:** ready-for-agent

- [ ] The public CAx-IF assembly `as1-oc-214` imports with its names, colours and nesting
- [ ] Repeated Parts share geometry
- [ ] Without occt-wasm, a STEP project fails with the install command and a GLB project works
- [ ] No CAD library code is in any output
