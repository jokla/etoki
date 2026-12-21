# 19: Parts written as code

**What to build:** `file: camera.ts` runs a TypeScript file that builds named Parts with replicad, in the prepare step. It then follows the same path as a STEP file. replicad is an optional dependency. The docs say that such a file is code that runs on the author's machine.

**Blocked by:** 17

**Status:** resolved

- [x] The spike's camera module, moved into an example project, renders
- [x] Editing the file prepares it again; editing the Script does not
- [x] An error in the file names the file and line
- [x] Without replicad the error gives the install command

## Comments

- The file default-exports `defineParts(() => CodePart[])`; `defineParts` is identity, from the virtual module `etoki-3d` (types in `plugins/3d/code.d.ts`). `replicad` inside the file is a virtual module re-exporting the instance Etoki started (the file never starts the kernel); it is not resolved from the author's node_modules. Other packages and relative files are bundled in with esbuild, and every input of the bundle goes through `source()`.
- Errors: esbuild errors and thrown errors are mapped through the bundle's source map to `file:line:col: message` (the entry as the Model wrote it, other files relative to the entry's folder). Several problems are an `AggregateError`.
- The code goes replicad `exportSTEP` (mm) then `readStep`, so STEP rules apply: z up by default, `detail`, `up`, repeats, nesting by "/" in names (`tower/post` is the Part `tower-post` unless claimed). `isCad` = STEP or code; `isCode` = `.ts`.
- Model text that reaches the page (schema descriptions) must not name replicad or occt: a test greps every output.
- The example `examples/camera-module` is the spike's camera, ported; its render was looked at (whole, open, sensor view).
