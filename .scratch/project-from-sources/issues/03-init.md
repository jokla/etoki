# 03: `etoki init`

**What to build:** `etoki init <folder>` writes the project of the spec, installs it and runs `setup`. `--3d`, `--no-voice`, `--no-setup` and `--packages` work as in the spec's table.

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [ ] Seam A: the files for each option; a folder in use is refused and stays untouched
- [ ] The sample passes `check` with no problems and no suggestions, voiced and silent
- [ ] With `--packages` the files are in `vendor/`, and the project works after it is moved, also after `npm ci`
- [ ] While the package is private and `--packages` is missing, it stops and says why
- [ ] It asks nothing, and ends with the next two things to type
- [ ] When `npm install` fails, it says so and how to go on from there

## Comments
