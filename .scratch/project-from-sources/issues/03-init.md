# 03: `etoki init`

**What to build:** `etoki init <folder>` writes the project of the spec, installs it and runs `setup`. `--3d`, `--no-voice`, `--no-setup` and `--packages` work as in the spec's table.

**Blocked by:** 01, 02

**Status:** resolved

- [x] Seam A: the files for each option; a folder in use is refused and stays untouched
- [x] The sample passes `check` with no problems and no suggestions, voiced and silent
- [x] With `--packages` the files are in `vendor/`, and the project works after it is moved, also after `npm ci`
- [x] While the package is private and `--packages` is missing, it stops and says why
- [x] It asks nothing, and ends with the next two things to type
- [x] When `npm install` fails, it says so and how to go on from there

## Answer

`src/project/init.ts`. In an empty home folder it took 55 s with all downloads, and the first render 8 s. The template is in the code, not in a `template/` folder. The project also gets a short `README.md`, for whoever receives it.

## Comments
