# 17: STEP import

**What to build:** `file: device.step` is converted in the prepare step with occt-wasm, keeping names, nesting, colours and repeated Parts. A setting trades detail for size, with a default relative to the Assembly's size. occt-wasm is an optional dependency.

**Blocked by:** 08

**Status:** resolved

- [x] The public CAx-IF assembly `as1-oc-214` imports with its names, colours and nesting
- [x] Repeated Parts share geometry
- [x] Without occt-wasm, a STEP project fails with the install command and a GLB project works
- [x] No CAD library code is in any output

## Comments

**21 December 2026.** Done.

- **as1-oc-214** was checked on this machine from the copy that comes in the npm package occt-import-js 0.0.23 (`test/testfiles/cax-if/as1-oc-214.stp`, originally from https://www.cax-if.org/cax/cax_stepLib.php). It carries no licence, so it is not in the repository, and its tests in `test/assembly-step.test.ts` only run with `ETOKI_AS1=<path to as1-oc-214.stp>`; CI skips them. Every other test writes its own STEP files with occt-wasm (`test/support/step.ts`).
- **One step in front:** `prepare/step.ts` turns the file into a glTF document, and all the rest is as for a GLB (ADR 0007).
- **Repeated Parts** are found after merging, by geometry (`prepare/repeats.ts`): if one turn and one move make a Part's pieces those of an earlier Part, vertex for vertex, it is stored as that one's geometry with a matrix on its node, and with materials of its own. So a Part is still one piece per material, its box, fading and xray are as before, and three.js shares the geometry on the graphics card too. It works for GLB as well, and does not depend on how a file repeats things.
- **The trade-off:** shapes repeated *inside* one Part are still stored each time: the six bolts of as1 are, being inside two brackets, three times and not six. Sharing them too would take a piece for each, or merging in the page. Resized and mirrored Parts are not shared. as1 goes from 57 KB to 39 KB, the spike's camera only from 186 to 183 KB.
- **`detail`** is `low`, `medium` or `high`, not a number: 0.4%, 0.1% or 0.025% of the Assembly's longest side, with a limit on the angle so that small round shapes stay round. These are first choices; issue 20 can judge them on large CAD.
- **`up`** was not in the issue, but CAD has z up and glTF y, so products lay on their backs. The default is `z` for STEP and `y` for GLB.
- **Names:** a placed product goes by its own name, and by its product's name if it only has a number or a reference.
- **occt-wasm** is an optional peer dependency of the Plugin, so npm does not install it by itself. The root has it for the tests.
