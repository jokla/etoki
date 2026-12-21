# 19: Parts written as code

**What to build:** `file: camera.ts` runs a TypeScript file that builds named Parts with replicad, in the prepare step. It then follows the same path as a STEP file. replicad is an optional dependency. The docs say that such a file is code that runs on the author's machine.

**Blocked by:** 17

**Status:** ready-for-agent

- [ ] The spike's camera module, moved into an example project, renders
- [ ] Editing the file prepares it again; editing the Script does not
- [ ] An error in the file names the file and line
- [ ] Without replicad the error gives the install command
