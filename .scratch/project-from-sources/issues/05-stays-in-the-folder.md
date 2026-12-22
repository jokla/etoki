# 05: `check` says when a project would break when moved

**What to build:** a suggestion for each file or Plugin that is named by a path leading out of the project folder. It does not fail.

**Blocked by:** none

**Status:** resolved

- [x] Models, Footage, Assembly files, fonts and Plugins
- [x] It names the file, the field, and the fix: copy into `assets/`, or install the Plugin by name
- [x] A symbolic link that leads out counts too
- [x] The repo's own examples show it for their Plugins, and tests that pin their output are updated

## Answer

`src/project/portable.ts`. A Plugin listed by name is left out: `npm install` brings it.

## Comments
